'use client';
import type { IdentityView } from '@cognicare/shared';
import { msg, useLang } from '../../lib/i18n';

/** Under any table that shows CameraResult. */
export const CAMERA_NOTE = msg('ตัวเลขกล้องคือสัดส่วนจุดตรวจ (ทุก 5 วินาที) ที่เจอหน้าผู้ป่วย อาจต่ำเพราะแสงน้อยหรือผู้ป่วยก้มหน้า "ควรตรวจสอบ" ขึ้นเมื่อตัวเลขต่ำหรือมีหลายคนหน้ากล้อง ใช้ประกอบการพิจารณาเท่านั้น');

export function ReviewChip() {
  const { t } = useLang();
  return <span className="cc-status" data-warn>{t('ควรตรวจสอบ')}</span>;
}

/** Camera check of one round, for doctors and caregivers only. */
export function CameraResult({ identity }: { identity: IdentityView | undefined }) {
  const { t } = useLang();
  if (identity?.status !== 'checked') return <span className="cc-muted">{t('ไม่ได้ใช้กล้อง')}</span>;
  if (identity.matchPct === null) return <span className="cc-muted">{t('ข้อมูลกล้องไม่พอ')}</span>;
  return <><b>{Math.round(identity.matchPct)}%</b>{identity.review && <> <ReviewChip /></>}</>;
}
