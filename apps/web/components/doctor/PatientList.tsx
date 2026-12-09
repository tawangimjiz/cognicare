'use client';
import { STATUS_META, type PatientSummary } from '@cognicare/shared';

export const FILTERS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'watch', label: STATUS_META.watch.label },
  { key: 'improving', label: STATUS_META.improving.label },
  { key: 'stable', label: STATUS_META.stable.label },
] as const;
export type Filter = (typeof FILTERS)[number]['key'];

/** days: the last 14 Bangkok dates (YYYY-MM-DD, oldest first); played: patient id → dates with a completed session (missing = not loaded). */
export function PatientList({ patients, selectedId, search, filter, days, played, onSearch, onFilter, onSelect }: {
  patients: PatientSummary[]; selectedId: string | undefined; search: string; filter: Filter;
  days: string[]; played: Record<string, Set<string>>;
  onSearch(v: string): void; onFilter(f: Filter): void; onSelect(id: string): void;
}) {
  const q = search.trim();
  const list = patients.filter((p) => (filter === 'all' || p.status === filter) && (!q || p.fullName.includes(q)));
  return (
    <section className="cc-card cc-dh-panel" aria-labelledby="dh-patients">
      <h2 id="dh-patients" className="cc-dh-h2">ผู้ป่วยในความดูแล</h2>
      <label htmlFor="dh-q" className="sr-only">ค้นหาผู้ป่วย</label>
      <input id="dh-q" type="search" className="cc-input" placeholder="ค้นหาชื่อผู้ป่วย" value={search} onChange={(e) => onSearch(e.target.value)} />
      <div className="cc-chips" role="group" aria-label="กรองตามการเทียบกับค่าฐาน">
        {FILTERS.map((f) => <button key={f.key} className="cc-chip" aria-pressed={filter === f.key} onClick={() => onFilter(f.key)}>{f.label}</button>)}
      </div>
      {list.length === 0
        ? <p className="cc-muted">{patients.length === 0 ? 'ยังไม่มีผู้ป่วยในความดูแล' : 'ไม่พบผู้ป่วยตามที่ค้นหา'}</p>
        : (
          <ul className="cc-dh-plist">
            {list.map((p) => {
              const set = played[p.id];
              const n = set ? days.filter((d) => set.has(d)).length : 0;
              return (
                <li key={p.id}>
                  <button className="cc-dh-prow" aria-current={selectedId === p.id ? 'true' : undefined} onClick={() => onSelect(p.id)}>
                    <span className="cc-dh-prow-text">
                      <span className="cc-dh-prow-name">{p.fullName}</span>
                      <span className={`cc-st-${p.status}`}>{STATUS_META[p.status].label}</span>
                    </span>
                    {set && (
                      <span className="cc-strip" role="img" aria-label={`เล่น ${n} จาก 14 วัน`}>
                        {days.map((d) => <span key={d} data-on={set.has(d) || undefined} />)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      <p className="cc-muted">ช่องสีครามคือวันที่เล่นใน 14 วันล่าสุด</p>
    </section>
  );
}
