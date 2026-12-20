'use client';
import { useEffect, useRef, useState } from 'react';
import { averageEmbedding } from '@cognicare/shared';
import { closeCamera, openCamera } from '../../lib/face/camera';
import { FACE_MODEL_VERSION, loadFaceEngine } from '../../lib/face/engine';
import { saveTemplate } from '../../lib/face/templates';
import { msg, useLang } from '../../lib/i18n';
import { Loading } from '../Loading';

export type EnrollResult = 'enrolled' | 'skipped' | 'unavailable';

const FRAMES = 5;
const GAP_MS = 500;
const TRIES = 20;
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
  const finish = useRef(onDone);
  finish.current = onDone;

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    let alive = true;
    loadFaceEngine().then(() => { if (alive) setEngineReady(true); }, () => { if (alive) finish.current('unavailable'); });
    return () => { alive = false; };
  }, []);

  // The camera is on only while this screen is visible and not finished.
  useEffect(() => {
    if (hidden || done) return;
    let alive = true;
    openCamera().then((stream) => {
      if (!alive || !video.current) { closeCamera(stream); return; }
      live.current = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (alive) finish.current('unavailable'); });
      video.current.srcObject = stream;
    }).catch(() => { if (alive) finish.current('unavailable'); });
    return () => {
      alive = false;
      closeCamera(live.current);
      live.current = null;
      setVideoReady(false);
    };
  }, [hidden, done]);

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
        if (r?.embedding) got.push(r.embedding);
        setTaken(got.length);
        setHint(!r || r.faces === 1 ? '' : r.faces ? msg('ให้มีคุณคนเดียวในกรอบ') : msg('ยังไม่เห็นหน้า ขยับมาให้อยู่ในกรอบ'));
      }
      if (live.current !== used) return; // skipped, left, or the tab was hidden: nothing is saved
      if (got.length < FRAMES) { setHint(msg('ยังไม่เรียบร้อย กดเริ่มอีกครั้ง หรือข้ามไปก่อนก็ได้')); return; }
      await saveTemplate({ patientId, embedding: averageEmbedding(got), modelVersion: FACE_MODEL_VERSION, enrolledAt: new Date().toISOString() });
      setDone(true);
    } catch {
      finish.current('unavailable');
    } finally {
      setTaken(null);
    }
  }

  if (done) {
    return (
      <section className="cc-sheet cc-cam">
        <h2 role="status">{t('เรียบร้อย เริ่มเล่นได้เลย')}</h2>
        <div className="cc-cam-actions"><button type="button" className="cc-btn cc-btn-primary" autoFocus onClick={() => onDone('enrolled')}>{t('ไปต่อ')}</button></div>
      </section>
    );
  }
  const ready = engineReady && videoReady;
  return (
    <section className="cc-sheet cc-cam" aria-labelledby="enroll-title">
      <h2 id="enroll-title">{t('มองกล้อง ให้หน้าอยู่ในกรอบ')}</h2>
      <div className="cc-cam-view">
        <video ref={video} autoPlay playsInline muted aria-hidden="true" onLoadedData={() => setVideoReady(true)} />
        <span className="cc-cam-oval" aria-hidden="true" />
      </div>
      <div className="cc-cam-hint">
        {ready ? <p role="status">{t(hint || (taken === null ? '' : msg('อยู่นิ่ง ๆ สักครู่')))}</p> : <Loading label={msg('กำลังเตรียมกล้อง...')} />}
      </div>
      <div className="cc-cam-actions">
        <button type="button" className="cc-btn cc-btn-primary" onClick={capture} disabled={!ready || taken !== null} aria-busy={taken !== null}>
          {taken === null ? t('เริ่ม') : <><span className="cc-spin" aria-hidden="true" />{t('{n} จาก {total}', { n: taken, total: FRAMES })}</>}
        </button>
        <button type="button" className="cc-btn cc-btn-outline" onClick={() => onDone('skipped')}>{t('ข้ามไปก่อน')}</button>
      </div>
    </section>
  );
}
