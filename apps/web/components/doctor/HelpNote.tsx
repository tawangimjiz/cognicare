'use client';
import { useId, useState, type ReactNode } from 'react';

/** A heading with a "?" button that opens its explanation inline (closed at first). No children: heading only. */
export function HelpNote({ title, label, level = 3, children }: { title: string; label: string; level?: 2 | 3; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <div className="cc-help">
      <div className="cc-help-head">
        <H className={level === 2 ? 'cc-dh-h2' : 'cc-dh-h3'}>{title}</H>
        {children && <button type="button" className="cc-help-btn" aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen((o) => !o)}>?</button>}
      </div>
      {children && <div id={id} hidden={!open} className="cc-muted cc-help-body">{children}</div>}
    </div>
  );
}
