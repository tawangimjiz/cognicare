'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMERA_MATCH_THRESHOLD, steadyTemplate } from '@cognicare/shared';
import { closeCamera, openCamera } from '../../lib/face/camera';
import { FACE_MODEL_VERSION, faceEngineDead, loadFaceEngine } from '../../lib/face/engine';
import { saveTemplate } from '../../lib/face/templates';
import { msg, useLang } from '../../lib/i18n';
import { Loading } from '../Loading';

export type EnrollResult = 'enrolled' | 'skipped' | 'unavailable';

const FRAMES = 5;
const GAP_MS = 500;
const TRIES = 20;
const IDLE_MS = 60000; // nothing happened for this long: the camera must not stay on
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Frames are read from the live video one at a time and never kept; only the averaged numbers are saved, on this device. */
export function FaceEnroll({ patientId, onDone }: { patientId: string; onDone(result: EnrollResult): void }) {
  const { t } = useLang();
  const video = useRef<HTMLVideoElement>(null);
  const live = useRef<MediaStream | null>(null); // null as soon as the camera is off
  const [hidden, setHidden] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [taken, setTaken] = useState<number | null>(null); // frames so far; null while not capturing
  const [hint, setHint] = useState('');
  const [done, setDone] = useState(false);
  const latest = useRef(onDone);
  latest.current = onDone;
  const over = useRef(false); // a late result must not report twice
  const finish = useCallback((result: EnrollResult) => {
    if (over.current) return;
    over.current = true;
    latest.current(result);
  }, []);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    let alive = true;
    loadFaceEngine().then(() => { if (alive) setEngineReady(true); }, () => { if (alive) finish('unavailable'); });
    return () => { alive = false; };
  }, [finish]);

  // Starts again at every step forward.
  useEffect(() => {
    if (done) return;
    const id = setTimeout(() => finish('skipped'), IDLE_MS);
    return () => clearTimeout(id);
  }, [engineReady, videoReady, taken, done, finish]);

  // The camera is on only while it can be used: engine ready, screen visible, not finished.
  useEffect(() => {
    if (!engineReady || hidden || done) return;
    let alive = true;
    openCamera().then((stream) => {
      if (!alive || !video.current) { closeCamera(stream); return; }
      live.current = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (alive) finish('unavailable'); });
      video.current.srcObject = stream;
    }).catch(() => { if (alive) finish('unavailable'); });
    return () => {
      alive = false;
      closeCamera(live.current);
      live.current = null;
      setVideoReady(false);
      void loadFaceEngine().then((engine) => engine.clear()).catch(() => undefined); // the last picture does not stay in memory
    };
  }, [engineReady, hidden, done, finish]);

  async function capture() {
    const used = live.current;
    if (!used || !video.current) return;
    const el = video.current;
    const got: number[][] = [];
    setTaken(0); setHint('');
    try {
      const engine = await loadFaceEngine();
      for (let i = 0; i < TRIES && got.length < FRAMES; i++) {
        if (i) await sleep(GAP_MS);
        if (live.current !== used) break;
        const r = await engine.embed(el).catch(() => null);
        if (faceEngineDead()) throw new Error('face engine stopped');
        if (r?.embedding) got.push(r.embedding);
        setTaken(got.length);
        setHint(!r || r.faces === 1 ? '' : r.faces ? msg('ให้มีคุณคนเดียวในกรอบ') : msg('ยังไม่เห็นหน้า ขยับมาให้อยู่ในกรอบ'));
      }
      if (live.current !== used) return; // skipped, left, or the tab was hidden: nothing is saved
      const embedding = got.length === FRAMES ? steadyTemplate(got, engine.similarity, CAMERA_MATCH_THRESHOLD) : null;
      if (!embedding) { setHint(msg('ยังไม่เรียบร้อย กดเริ่มอีกครั้ง หรือข้ามไปก่อนก็ได้')); return; }
      await saveTemplate({ patientId, embedding, modelVersion: FACE_MODEL_VERSION, enrolledAt: new Date().toISOString() });
      setDone(true);
    } catch {
      finish('unavailable');
    } finally {
      setTaken(null);
    }
  }

  if (done) {
    return (
      <section className="cc-sheet cc-cam">
        <h2 role="status">{t('เรียบร้อย เริ่มเล่นได้เลย')}</h2>
        <div className="cc-cam-actions"><button type="button" className="cc-btn cc-btn-primary" autoFocus onClick={() => finish('enrolled')}>{t('ไปต่อ')}</button></div>
      </section>
    );
  }
  return (
    <section className="cc-sheet cc-cam" aria-labelledby="enroll-title">
      <h2 id="enroll-title">{t('มองกล้อง ให้หน้าอยู่ในกรอบ')}</h2>
      <div className="cc-cam-view">
        <video ref={video} autoPlay playsInline muted aria-hidden="true" onLoadedData={() => setVideoReady(true)} />
        <span className="cc-cam-oval" aria-hidden="true" />
      </div>
      <div className="cc-cam-hint">
        {videoReady ? <p role="status">{t(hint || (taken === null ? '' : msg('อยู่นิ่ง ๆ สักครู่')))}</p> : <Loading label={msg('กำลังเตรียมกล้อง...')} />}
      </div>
      <div className="cc-cam-actions">
        <button type="button" className="cc-btn cc-btn-primary" onClick={capture} disabled={!videoReady || taken !== null} aria-busy={taken !== null}>
          {taken === null ? t('เริ่ม') : <><span className="cc-spin" aria-hidden="true" />{t('{n} จาก {total}', { n: taken, total: FRAMES })}</>}
        </button>
        <button type="button" className="cc-btn cc-btn-outline" onClick={() => finish('skipped')}>{t('ข้ามไปก่อน')}</button>
      </div>
    </section>
  );
}
