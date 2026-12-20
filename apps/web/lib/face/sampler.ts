import { CAMERA_MATCH_THRESHOLD, CAMERA_SAMPLE_MS, addSample, classifySample, emptyCounts } from '@cognicare/shared';
import type { FaceTemplate, IdentityCounts } from '@cognicare/shared';
import { closeCamera, openCamera } from './camera';
import { loadFaceEngine } from './engine';

/**
 * Looks at the camera every CAMERA_SAMPLE_MS and counts the results; nothing else is kept. Never throws:
 * without a camera, permission or models the counts stay at 0. The camera is off while the tab is hidden.
 * `onCamera` reports when the camera goes on or off.
 */
export function startSampler({ template, onCamera }: { template: FaceTemplate; onCamera(on: boolean): void }): { stop(): IdentityCounts } {
  let counts = emptyCounts();
  let stopped = false;
  let busy = false;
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

  async function open() {
    try {
      await loadFaceEngine(); // before the camera, so it is never on without being used
      if (stopped || document.hidden) return;
      const opened = await openCamera();
      if (stopped || document.hidden || stream) { closeCamera(opened); return; } // things changed while the permission prompt was open
      stream = opened;
      opened.getVideoTracks()[0].addEventListener('ended', () => { if (stream === opened) close(); });
      video.srcObject = opened;
      onCamera(true);
      await video.play();
    } catch { /* play goes on without the camera */ }
  }

  async function check() {
    const used = stream;
    // muted: the system paused the camera, so the picture is black or frozen
    if (busy || !used || video.readyState < 2 || used.getVideoTracks()[0].muted) return;
    busy = true;
    try {
      const engine = await loadFaceEngine();
      const { faces, embedding } = await engine.embed(video);
      const similarity = embedding && engine.similarity(embedding, template.embedding);
      if (stream === used) counts = addSample(counts, classifySample(faces, similarity, CAMERA_MATCH_THRESHOLD));
    } catch { /* a check that could not be made is not counted */ } finally {
      busy = false;
    }
  }

  const onVisibility = () => { if (document.hidden) close(); else void open(); };
  document.addEventListener('visibilitychange', onVisibility);
  const timer = setInterval(() => void check(), CAMERA_SAMPLE_MS);
  void open();

  return {
    stop() {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      close();
      return counts;
    },
  };
}
