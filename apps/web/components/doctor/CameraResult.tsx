'use client';
import type { IdentityView } from '@cognicare/shared';
import { msg, useLang } from '../../lib/i18n';

/** Under any table that shows CameraResult. */
export const CAMERA_NOTE = msg('ตัวเลขกล้องคือสัดส่วนจุดตรวจ (ทุก 5 วินาที) ที่ใบหน้าตรงกับที่ลงทะเบียนไว้ในเครื่อง อาจต่ำเพราะแสงน้อย มุมกล้อง แว่นตา ก้มหน้า หรือมีผู้ดูแลนั่งอยู่ด้วย ไม่ได้แปลว่ามีคนเล่นแทน ใช้ประกอบการพิจารณาเท่านั้น');

/** Outside the camera column the label must name the camera. */
export function ReviewChip({ label = msg('ควรตรวจสอบ') }: { label?: string }) {
  const { t } = useLang();
  return <span className="cc-status" data-warn>{t(label)}</span>;
}

/** Camera check of one round, for doctors and caregivers only. */
export function CameraResult({ identity }: { identity: IdentityView | undefined }) {
  const { t } = useLang();
  if (identity?.status === 'camera_unavailable') return <span className="cc-muted">{t('กล้องใช้ไม่ได้')}</span>;
  if (identity?.status !== 'checked') return <span className="cc-muted">{t('ไม่ได้ใช้กล้อง')}</span>;
  if (identity.matchPct === null) return <span className="cc-muted">{t('ข้อมูลกล้องไม่พอ')}</span>;
  return <><b>{Math.floor(identity.matchPct)}%</b> {t('(ตรวจ {n} ครั้ง)', { n: identity.samples })}{identity.review && <> <ReviewChip /></>}</>;
}
