import type { ReactNode } from 'react';

// Shown in the patient game frame when a game has no build yet. Patient-only (GameEmbed is used by /patient/games/[id] only).
export default function ComingSoon({ name, onBack }: { name: string; onBack?: () => void }): ReactNode {
  return (
    <div className="cc-card cc-home-msg" role="status">
      <h2 style={{ margin: 0, fontSize: 26 }}>{name} กำลังพัฒนา</h2>
      <p style={{ fontSize: 19 }}>ตอนนี้ลองเล่น &quot;จับผิดภาพ&quot; ได้เลย</p>
      {onBack && (
        <button type="button" className="cc-btn cc-btn-primary" style={{ padding: '0 28px' }} onClick={onBack}>
          กลับหน้าหลัก
        </button>
      )}
    </div>
  );
}
