'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loading } from './Loading';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { GAMES, IDLE_THRESHOLD_MS, STREAM_EVENT_TYPES, finalizeCounts, parseGameMessage } from '@cognicare/shared';
import type {
  Tier, AccessibilitySettings, EndSessionBody, GameSlug, GameToHost, HostToGame, SessionDto, SessionEventInput, StartSessionResponse, StreamEventInput, StreamEventType,
} from '@cognicare/shared';
import ComingSoon from './ComingSoon';
import { Icon } from './Icon';
import { CameraGate, type PlayIdentity } from './patient/CameraGate';
import { api, ApiError } from '../lib/api';
import { startSampler, type Sampler } from '../lib/face/sampler';
import { msg, useLang } from '../lib/i18n';
import { DROPPED, enqueue, flushOutbox, stashLeft } from '../lib/outbox';

export interface GameEmbedProps {
  gameId: GameSlug | 'mock' | 'mock-oneback';
  settings: AccessibilitySettings;
  patientId: string;
  onStart(tier: Tier, clientVersion: string | null): Promise<StartSessionResponse>;
  onExit(): void;
  fallback?: ReactNode;
}

// The mock page speaks as 'spot' (mock) or 'oneback' (mock-oneback); parseGameMessage only accepts real slugs.
export const bridgeId = (id: GameEmbedProps['gameId']): GameSlug => (id === 'mock' ? 'spot' : id === 'mock-oneback' ? 'oneback' : id);

const BATCH_MS = 2000;
const BATCH_SIZE = 50;

// crypto.randomUUID exists only in secure contexts (https/localhost); a tablet on http://<lan-ip> needs the fallback.
function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Streamed (new-format) events only; picks the API's fields because it rejects unknown ones (e.g. `at`). */
function toStreamEvent(e: SessionEventInput): StreamEventInput | null {
  if (e.tMs === undefined || !(STREAM_EVENT_TYPES as readonly string[]).includes(e.type)) return null;
  const { tMs, x, y, spotId, reactionTimeMs, data } = e;
  return { clientEventId: uuid(), type: e.type as StreamEventType, tMs, x, y, spotId, reactionTimeMs, data };
}

type EndResult = Extract<GameToHost, { type: 'session:end' }>['result'];
/** The session opened after the player had stopped waiting for it, and the game closed it at once: not a round. */
const neverPlayed = (r: EndResult) => r.status === 'abandoned' && !r.scores.length && r.totalDurationMs < 1000;
const endBody = (r: EndResult, counts: ReturnType<Sampler['stop']> | null, identity: PlayIdentity | null): EndSessionBody =>
  ({ ...r, identity: finalizeCounts(counts, identity?.mode === 'off' ? identity.status : 'camera_unavailable') });

/**
 * The unfinished round's session:end. A game posts it from its `pagehide` handler, but a posted message arrives after
 * the host has stopped listening; so the host sets that handler off itself and takes the message inside the call.
 */
function askForUnfinished(win: Window): unknown {
  let left: unknown = null;
  const own = window.postMessage;
  window.postMessage = ((data: unknown) => { left = data; }) as typeof window.postMessage;
  try {
    win.dispatchEvent(new Event('pagehide'));
  } finally {
    window.postMessage = own;
  }
  return left;
}

export default function GameEmbed({ gameId, settings, patientId, onStart, onExit, fallback }: GameEmbedProps) {
  const router = useRouter();
  const { t } = useLang();
  const [state, setState] = useState<'checking' | 'ready' | 'missing'>('checking');
  // Exit bar shown when the game gets no session:saved: the end is queued offline, or the session was already ended (409).
  const [exitNote, setExitNote] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // sessionId of the current start attempt (null if it failed). Games send events right after session:start,
  // before the API answers; awaiting this holds them (in arrival order) until the id is known.
  const started = useRef<Promise<string | null> | null>(null);
  const openId = useRef<string | null>(null); // `started`, readable at once: a closing page cannot await
  const buffer = useRef<{ sessionId: string; events: StreamEventInput[] } | null>(null);
  const batchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // null until the camera question is settled; the game is not mounted before that.
  const [identity, setIdentity] = useState<PlayIdentity | null>(null);
  const sampler = useRef<Sampler | null>(null);
  const starts = useRef(0); // number of the latest session:start
  const [cameraOn, setCameraOn] = useState(false);
  const mounted = useRef(true);

  const [version, setVersion] = useState<string | null>(null);
  // Keep latest props without re-subscribing the message listener.
  const latest = useRef({ settings, patientId, onStart, onExit, version, identity });
  latest.current = { settings, patientId, onStart, onExit, version, identity };

  const src = gameId === 'mock-oneback' ? '/games/mock/index.html?mode=oneback' : `/games/${gameId}/index.html`;

  useEffect(() => {
    let alive = true;
    setState('checking');
    setVersion(null);
    // version.json is written by `npm run game:publish`; absent (mock, hand-copied builds) -> no ?v= param.
    const ver: Promise<string | null> =
      gameId === 'mock' || gameId === 'mock-oneback'
        ? Promise.resolve(null)
        : fetch(`/games/${gameId}/version.json`, { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => (typeof j?.version === 'string' && /^[0-9a-f]{6,64}$/.test(j.version) ? (j.version as string) : null))
            .catch(() => null);
    Promise.all([fetch(src, { method: 'HEAD' }).then((r) => r.ok, () => false), ver]).then(([ok, v]) => {
      if (!alive) return;
      setVersion(v);
      setState(ok ? 'ready' : 'missing');
    });
    return () => {
      alive = false;
    };
  }, [src, gameId]);

  const post = useCallback((msg: HostToGame) => {
    frame.current?.contentWindow?.postMessage(msg, window.location.origin);
  }, []);

  // Moves buffered events into the outbox as one `events` item. Never throws: without IndexedDB the events are dropped.
  const enqueueBuffer = useCallback(async () => {
    clearTimeout(batchTimer.current);
    batchTimer.current = undefined;
    const b = buffer.current;
    buffer.current = null;
    if (!b?.events.length) return;
    const pid = latest.current.patientId;
    try {
      await enqueue({ patientId: pid, sessionId: b.sessionId, kind: 'events', body: { events: b.events } });
    } catch (err) {
      console.warn('outbox unavailable; dropped streamed events', err);
      return;
    }
    void flushOutbox(pid).catch(() => undefined);
  }, []);

  useEffect(() => {
    const onOnline = () => void flushOutbox(patientId, { force: true }).catch(() => undefined);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [patientId]);

  // Leaving the page (exit button, navigation) must not lose buffered events.
  useEffect(() => () => void enqueueBuffer(), [enqueueBuffer]);

  const stopSampler = useCallback(() => {
    const counts = sampler.current?.stop() ?? null;
    sampler.current = null;
    return counts;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stopSampler(); };
  }, [stopSampler]);

  // Tab closed, reload, or a link to another page in the middle of a round: keep it as left. Layout effect: its cleanup
  // runs while the iframe is still in the page.
  useLayoutEffect(() => {
    const leave = () => {
      const win = frame.current?.contentWindow;
      const sessionId = openId.current;
      if (!win || !sessionId) return;
      const m = parseGameMessage(askForUnfinished(win), bridgeId(gameId));
      if (m?.type !== 'session:end' || neverPlayed(m.result)) return;
      const { patientId: pid, identity: who } = latest.current;
      openId.current = null;
      started.current = null;
      const events = buffer.current?.sessionId === sessionId ? buffer.current.events : [];
      try {
        stashLeft([
          ...(events.length ? [{ patientId: pid, sessionId, kind: 'events' as const, body: { events } }] : []),
          { patientId: pid, sessionId, kind: 'end' as const, body: endBody(m.result, stopSampler(), who) },
        ]);
        buffer.current = null;
      } catch (err) {
        console.warn('unfinished round not kept', err);
      }
    };
    // Back from the browser's page cache: the round is already kept as left, so start afresh.
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', onShow);
      leave();
      void flushOutbox(latest.current.patientId).catch(() => undefined);
    };
  }, [gameId, stopSampler]);

  useEffect(() => {
    if (state !== 'ready') return;
    const onMessage = async (e: MessageEvent) => {
      // Only our own iframe on our own origin.
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = parseGameMessage(e.data, bridgeId(gameId));
      if (!m) return;
      const h = latest.current;
      try {
        switch (m.type) {
          case 'ready':
            post({ v: 1, source: 'cognicare-host', type: 'init', settings: h.settings, locale: 'th', idleMs: IDLE_THRESHOLD_MS });
            break;
          case 'session:start': {
            stopSampler(); // a round that never ended
            const mine = ++starts.current;
            openId.current = null;
            setExitNote(null);
            const p = h.onStart(m.tier, h.version ?? (gameId.startsWith('mock') ? 'mock' : null));
            started.current = p.then((r) => r.sessionId, () => null); // failed start: held events are discarded
            let r: StartSessionResponse;
            try {
              r = await p;
            } catch (err) {
              if (mine !== starts.current) break;
              throw err;
            }
            if (mine !== starts.current) break; // the game has started another round since
            openId.current = r.sessionId;
            if (mounted.current && h.identity?.mode === 'sample') sampler.current = startSampler({ template: h.identity.template, onCamera: setCameraOn });
            post({ v: 1, source: 'cognicare-host', type: 'session:started', sessionId: r.sessionId });
            break;
          }
          case 'session:event': {
            const ev = toStreamEvent(m.event);
            const round = started.current;
            if (!ev || !round) break; // legacy events: games send them again in session:end.result.events
            const sid = await round;
            if (!sid) break;
            if (started.current === round && (ev.type === 'pause' || ev.type === 'resume')) sampler.current?.setPaused(ev.type === 'pause');
            if (buffer.current && buffer.current.sessionId !== sid) await enqueueBuffer();
            buffer.current ??= { sessionId: sid, events: [] };
            buffer.current.events.push(ev);
            if (buffer.current.events.length >= BATCH_SIZE) await enqueueBuffer();
            else batchTimer.current ??= setTimeout(() => void enqueueBuffer(), BATCH_MS);
            break;
          }
          case 'session:end': {
            const sid = started.current ? await started.current : null;
            const counts = stopSampler();
            if (!sid) throw new Error('no active session');
            started.current = null;
            openId.current = null;
            if (neverPlayed(m.result)) break;
            const body = endBody(m.result, counts, h.identity);
            await enqueueBuffer();
            // Legacy games (One Back) put their events in result; only the camera counts are added here.
            let seq: number;
            try {
              seq = await enqueue({ patientId: h.patientId, sessionId: sid, kind: 'end', body });
            } catch (err) {
              // No IndexedDB (private mode, storage full): end directly as before the outbox; API errors go to the catch below.
              console.warn('outbox unavailable; ending session directly', err);
              const session = await api.endSession(sid, body);
              post({ v: 1, source: 'cognicare-host', type: 'session:saved', session });
              break;
            }
            const done = await flushOutbox(h.patientId);
            if (done.get(seq) === DROPPED) {
              // The API rejected the result; it is not queued, so don't promise a later send.
              post({ v: 1, source: 'cognicare-host', type: 'error', message: 'rejected' });
              setExitNote(msg('บันทึกผลรอบนี้ไม่สำเร็จ กรุณาแจ้งเจ้าหน้าที่'));
            } else if (done.has(seq)) {
              const session = done.get(seq) as SessionDto | undefined; // undefined: 409, ended earlier
              if (session) post({ v: 1, source: 'cognicare-host', type: 'session:saved', session });
              else setExitNote(msg('รอบนี้บันทึกไว้แล้ว'));
            } else {
              post({ v: 1, source: 'cognicare-host', type: 'session:queued' });
              setExitNote(msg('บันทึกผลไว้ในเครื่องแล้ว จะส่งให้อัตโนมัติเมื่อมีอินเทอร์เน็ต'));
            }
            break;
          }
          case 'exit':
            h.onExit();
            break;
        }
      } catch (err) {
        if (err instanceof ApiError && err.code === 'CONSENT_REQUIRED') { router.replace('/patient/consent'); return; }
        post({ v: 1, source: 'cognicare-host', type: 'error', message: err instanceof Error ? err.message : 'error' });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [state, gameId, post, router, enqueueBuffer, stopSampler]);

  if (state === 'checking') return <Loading card label={msg('กำลังโหลดเกม...')} />;
  if (state === 'missing') {
    const name = t(GAMES.find((g) => g.id === gameId)?.name ?? gameId);
    return <>{fallback ?? <ComingSoon name={name} onBack={onExit} />}</>;
  }
  if (!identity) return <CameraGate patientId={patientId} onDone={setIdentity} />;
  return (
    <>
      {exitNote && (
        <div className="cc-card cc-exitnote">
          <p role="status">{t(exitNote)}</p>
          <button type="button" className="cc-btn cc-btn-primary" onClick={onExit}>{t('กลับหน้าหลัก')}</button>
        </div>
      )}
      {/* above the game, so it never covers the game's buttons; the space is kept while the camera is off */}
      {identity.mode === 'sample' && (
        <div className="cc-cam-slot" role="status">
          {cameraOn && <span className="cc-cam-on"><Icon name="camera" size={24} />{t('กล้องเปิดอยู่')}</span>}
        </div>
      )}
      <iframe
        ref={frame}
        src={version ? `${src}?v=${version}` : src}
        title={t('เกม {id}', { id: gameId })}
        style={{ width: '100%', height: 'calc(75vh / var(--font-scale, 1))', border: 0 }}
        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
        allow="fullscreen; autoplay"
      />
    </>
  );
}
