'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

/** Uncontrolled keypad: remount it (change `key`) to clear the entered digits. */
export function PinPad({ length, onComplete, disabled }: { length: 4; onComplete(pin: string): void; disabled: boolean }) {
  const [pin, setPin] = useState('');
  const pinRef = useRef('');

  const press = useCallback((k: string) => {
    if (disabled) return;
    const cur = pinRef.current;
    if (k === 'del') { pinRef.current = cur.slice(0, -1); setPin(pinRef.current); return; }
    if (cur.length >= length) return;
    pinRef.current = cur + k;
    setPin(pinRef.current);
    if (pinRef.current.length === length) onComplete(pinRef.current);
  }, [disabled, length, onComplete]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  return (
    <>
      <div className="cc-pindots" role="status" aria-label={`ใส่แล้ว ${pin.length} จาก ${length} หลัก`}>
        {Array.from({ length }, (_, i) => <span key={i} aria-hidden="true" data-on={i < pin.length} />)}
      </div>
      <div className="cc-pinpad">
        {KEYS.map((k, i) => k === '' ? (
          <span key={i} className="cc-pinkey cc-pinkey-empty" aria-hidden="true" />
        ) : (
          <button key={i} type="button" className={`cc-pinkey${k === 'del' ? ' cc-pinkey-del' : ''}`} disabled={disabled}
            aria-label={k === 'del' ? 'ลบตัวเลขล่าสุด' : k} onClick={() => press(k)}>
            {k === 'del' ? 'ลบ' : k}
          </button>
        ))}
      </div>
    </>
  );
}
