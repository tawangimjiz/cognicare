'use client';
import { STATUS_META, type PatientSummary } from '@cognicare/shared';
import { msg, useLang } from '../../lib/i18n';

export const FILTERS = [
  { key: 'all', label: msg('ทั้งหมด') },
  { key: 'watch', label: msg('ต่ำกว่า') },
  { key: 'improving', label: msg('สูงกว่า') },
  { key: 'stable', label: msg('ใกล้เคียง') },
  { key: 'new', label: msg('ยังไม่มี') },
] as const;
export type Filter = (typeof FILTERS)[number]['key'];

/** days: the last 14 Bangkok dates (YYYY-MM-DD, oldest first), matched against each patient's playDays14. */
export function PatientList({ patients, selectedId, search, filter, days, onSearch, onFilter, onSelect }: {
  patients: PatientSummary[]; selectedId: string | undefined; search: string; filter: Filter; days: string[];
  onSearch(v: string): void; onFilter(f: Filter): void; onSelect(id: string): void;
}) {
  const { t } = useLang();
  const q = search.trim();
  const list = patients.filter((p) => (filter === 'all' || p.status === filter) && (!q || p.fullName.includes(q)));
  return (
    <section className="cc-card cc-dh-panel" aria-labelledby="dh-patients">
      <h2 id="dh-patients" className="cc-dh-h2">{t('ผู้ป่วยในความดูแล')}</h2>
      <label htmlFor="dh-q" className="sr-only">{t('ค้นหาผู้ป่วย')}</label>
      <input id="dh-q" type="search" className="cc-input" placeholder={t('ค้นหาชื่อผู้ป่วย')} value={search} onChange={(e) => onSearch(e.target.value)} />
      <div className="cc-chips" role="group" aria-label={t('กรองตามการเทียบกับค่าฐาน')}>
        {FILTERS.map((f) => <button key={f.key} className="cc-chip" aria-label={f.key === 'all' ? undefined : t(STATUS_META[f.key].label)} aria-pressed={filter === f.key} onClick={() => onFilter(f.key)}>{t(f.label)}</button>)}
      </div>
      {list.length === 0
        ? <p className="cc-muted">{t(patients.length === 0 ? 'ยังไม่มีผู้ป่วยในความดูแล' : 'ไม่พบผู้ป่วยตามที่ค้นหา')}</p>
        : (
          <ul className="cc-dh-plist">
            {list.map((p) => {
              const set = new Set(p.playDays14);
              const n = days.filter((d) => set.has(d)).length;
              return (
                <li key={p.id}>
                  <button className="cc-dh-prow" aria-current={selectedId === p.id ? 'true' : undefined} onClick={() => onSelect(p.id)}>
                    <span className="cc-dh-prow-text">
                      <span className="cc-dh-prow-name">{p.fullName}</span>
                      <span className={`cc-st-${p.status}${p.status === 'watch' || p.status === 'new' ? '' : ' sr-only'}`}>{t(STATUS_META[p.status].label)}</span>
                    </span>
                    <span className="cc-strip" role="img" aria-label={t('เล่น {n} จาก 14 วัน', { n })}>
                      {days.map((d) => <span key={d} data-on={set.has(d) || undefined} />)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      <p className="cc-muted">{t('ช่องเข้มคือวันที่เล่น (14 วัน)')}</p>
    </section>
  );
}
