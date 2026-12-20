import { CAMERA_MATCH_THRESHOLD, CAMERA_SAMPLE_MS, CAMERA_SLOW_LIMIT, addSample, classifySample, emptyCounts, nextSlowRun } from '@cognicare/shared';
import type { FaceTemplate, IdentityCounts } from '@cognicare/shared';
import { closeCamera, openCamera } from './camera';
import { faceEngineDead, loadFaceEngine, type FaceEngine } from './engine';

export interface Sampler {
  /** While the game is paused no checks are made; the camera stays on, so it does not ask for permission again. */
  setPaused(paused: boolean): void;
  stop(): IdentityCounts;
}

/**
 * Looks at the camera every CAMERA_SAMPLE_MS and counts the results; nothing else is kept. Never throws:
 * without a camera, permission or models the counts stay at 0. The camera is off while the tab is hidden.
 * `onCamera` reports when the camera goes on or off.
 */
export function startSampler({ template, onCamera }: { template: FaceTemplate; onCamera(on: boolean): void }): Sampler {
  let counts = emptyCounts();
  let ended = false; // stopped, or given up for this round
  let paused = false;
  let busy = false;
  let slowRun = 0;
  let engine: FaceEngine | null = null;
  let stream: MediaStream | null = null;
  const video = document.createElement('video'); // not shown
  video.muted = true;
  video.playsInline = true;

  function close() {
    if (!stream) return;
    closeCamera(stream);
    stream = null;
    video.srcObject = null;
    onCamera(false);
  }

  function end() {
    ended = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    close();
  }

  async function open() {
    let opened: MediaStream | null = null;
    try {
      engine = await loadFaceEngine(); // before the camera, so it is never on without being used
      if (ended || document.hidden) return;
      opened = await openCamera();
      if (ended || document.hidden || stream) { closeCamera(opened); return; } // things changed while the camera was opening
      const mine = opened;
      stream = mine;
      mine.getVideoTracks()[0].addEventListener('ended', () => { if (stream === mine) close(); });
      video.srcObject = mine;
      onCamera(true);
      await video.play();
    } catch {
      // play goes on without the camera; it must not stay on unused
      if (opened && stream === opened) close();
    }
  }

  async function check() {
    if (faceEngineDead()) { end(); return; }
    const used = stream;
    // muted: the system paused the camera, so the picture is black or frozen
    if (busy || paused || !engine || !used || video.paused || video.readyState < 3 || used.getVideoTracks()[0].muted) return;
    busy = true;
    const from = performance.now();
    try {
      const { faces, embedding } = await engine.embed(video);
      const similarity = embedding && engine.similarity(embedding, template.embedding);
      if (stream === used) counts = addSample(counts, classifySample(faces, similarity, CAMERA_MATCH_THRESHOLD));
    } catch { /* a check that could not be made is not counted */ }
    busy = false;
    slowRun = nextSlowRun(slowRun, performance.now() - from);
    if (faceEngineDead() || slowRun >= CAMERA_SLOW_LIMIT) end();
  }

  const onVisibility = () => { if (document.hidden) close(); else void open(); };
  document.addEventListener('visibilitychange', onVisibility);
  const timer = setInterval(() => void check(), CAMERA_SAMPLE_MS);
  void open();

  return {
    setPaused(p) { paused = p; },
    stop() {
      end();
      void engine?.clear().catch(() => undefined); // after a check that is still running
      return counts;
    },
  };
}
