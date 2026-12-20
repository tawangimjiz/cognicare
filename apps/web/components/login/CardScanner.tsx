'use client';
import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { cardTokenFromUrl } from '@cognicare/shared';
import { useLang } from '../../lib/i18n';

export function CardScanner({ onToken, onFallback }: { onToken(token: string): void; onFallback(): void }) {
  const { t } = useLang();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onTokenRef = useRef(onToken);
  const [noCamera, setNoCamera] = useState(false);

  useEffect(() => { onTokenRef.current = onToken; }, [onToken]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let done = false;
    const stop = () => {
      done = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) { setNoCamera(true); return; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (done) { s.getTracks().forEach((track) => track.stop()); return; }
        stream = s;
        const video = videoRef.current!;
        video.srcObject = s;
        await video.play();
        tick();
      } catch {
        if (!done) setNoCamera(true);
      }
    }

    function tick() {
      if (done) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA && video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(img.data, img.width, img.height);
          const token = code ? cardTokenFromUrl(code.data) : null;
          if (token) {
            stop();
            onTokenRef.current(token);
            return;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    }

    void start();
    return stop;
  }, []);

  return (
    <div className="cc-stack">
      <h1>{t('ส่องบัตรให้อยู่ในกรอบ')}</h1>
      {noCamera ? (
        <p role="alert" className="cc-err">{t('เปิดแอปกล้องของเครื่อง ส่องที่ QR แล้วแตะลิงก์ที่ขึ้นมา')}</p>
      ) : (
        <>
          <div className="cc-scanview" aria-hidden="true">
            <video ref={videoRef} muted playsInline />
            <div className="cc-scanframe" />
          </div>
          <canvas ref={canvasRef} hidden />
          <p className="cc-muted">{t('กล้องจะอ่านบัตรเองเมื่อเห็น QR ชัด หรือเปิดแอปกล้องของเครื่องแล้วแตะลิงก์ที่ขึ้นมาก็ได้')}</p>
        </>
      )}
      <button type="button" className="cc-btn cc-btn-outline" onClick={onFallback}>{t('ใช้ HN และ PIN แทน')}</button>
    </div>
  );
}
