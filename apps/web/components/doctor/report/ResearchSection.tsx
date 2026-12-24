import { DOMAINS, INDICATOR_TH, type BaselineTrendResponse, type DifficultyThresholdResponse } from '@cognicare/shared';
import { MONTHS } from '../../../lib/format';
import { useLang } from '../../../lib/i18n';
import { ThresholdLine, ZTrendChart, zAxisMax, type ZSeries } from '../../charts';
import { Icon } from '../../Icon';
import { Loading } from '../../Loading';
import { domainTh, gameName, short, type T } from './labels';

const EXTRA_COLORS = ['#7C3AED', '#BE185D', '#0F766E', '#52697A'];

/** One line per domain-score metric, post-baseline points only; colour = domain colour unless already taken. */
function zSeries(bt: BaselineTrendResponse, t: T): ZSeries[] {
  const used = new Set<string>();
  return bt.metrics.filter((m) => m.kind === 'domain_score' && m.baseline).map((m) => {
    const own = DOMAINS.find((d) => d.key === m.domain)?.color;
    const color = own && !used.has(own) ? own : EXTRA_COLORS.find((c) => !used.has(c)) ?? '#52697A';
    used.add(color);
    return { label: `${t(domainTh(m.domain))} · ${t(gameName(m.game))}`, color, points: m.points.filter((p) => !p.inBaseline).map((p) => ({ t: new Date(p.at).getTime(), z: p.z })) };
  }).filter((s) => s.points.length > 0);
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="cc-rp-legend">
      {items.map((s) => <li key={s.label}><span className="cc-rp-swatch" style={{ background: s.color }} />{s.label}</li>)}
    </ul>
  );
}

/** z-scores, every indicator and the difficulty trend; closed at first, printed only when open. */
export function ResearchSection({ bt, btErr, dt, dtErr }: { bt: BaselineTrendResponse | null; btErr: string; dt: DifficultyThresholdResponse | null; dtErr: string }) {
  const { t } = useLang();
  return (
    <details className="cc-card cc-rp-card cc-rp-details cc-rp-research">
      <summary><Icon name="chevright" size={20} /> <h2 className="cc-dh-h2">{t('สำหรับงานวิจัย')}</h2> <span className="cc-rp-cue cc-rp-cue-show">{t('(แสดง)')}</span><span className="cc-rp-cue cc-rp-cue-hide">{t('(ซ่อน)')}</span></summary>
      <div className="cc-rp-row">
        <section className="cc-rp-research-part" aria-labelledby="rp-z">
          <h3 id="rp-z" className="cc-dh-h3">{t('แนวโน้มเทียบกับค่าฐานของตัวเอง')}</h3>
          {btErr ? <p className="cc-muted">{t(btErr)}</p>
            : !bt ? <Loading />
            : !bt.metrics.some((m) => m.baseline) ? <p className="cc-muted">{t('ยังไม่มีค่าฐาน (ต้องเล่นอย่างน้อย {n} รอบ)', { n: bt.config.baselineSessions })}</p>
            : (() => {
              const series = zSeries(bt, t);
              const indicators = bt.metrics.filter((m) => m.kind === 'indicator');
              return (
                <>
                  <p className="cc-muted">
                    {t('ค่าฐานคือค่าเฉลี่ยจาก {n} รอบแรกของผู้ป่วยเอง ค่าติดลบคือแย่กว่าค่าฐาน แถบเขียวคือช่วงที่แกว่งตามปกติของคนนี้ (±1 SD) เส้นประคือ ±{z} SD (SD คือหน่วยที่บอกว่าห่างจากค่าฐานเท่าไร เทียบกับความแกว่งปกติของคนนี้)', { n: bt.config.baselineSessions, z: bt.config.alertZ })}
                  </p>
                  {series.length ? (
                    <>
                      <ZTrendChart series={series} alertZ={bt.config.alertZ} xLabel={(ms) => short(new Date(ms), t)} />
                      {(() => { const yMax = zAxisMax(series, bt.config.alertZ); return series.some((x) => x.points.some((q) => Math.abs(q.z) > yMax)) && <p className="cc-muted">{t('จุดกลวงคือค่าที่เกินขอบกราฟ (±{max})', { max: yMax })}</p>; })()}
                      <Legend items={series} />
                    </>
                  ) : <p className="cc-muted">{t('มีค่าฐานแล้ว ยังไม่มีรอบที่เล่นหลังช่วงค่าฐาน')}</p>}
                  {indicators.length > 0 && (
                    <details className="cc-rp-details">
                      <summary><Icon name="chevright" size={20} /> {t('ตัวชี้วัดย่อย')} <span className="cc-rp-cue cc-rp-cue-show">{t('(แสดง)')}</span><span className="cc-rp-cue cc-rp-cue-hide">{t('(ซ่อน)')}</span></summary>
                      <p className="cc-muted">{t('z คือจำนวน SD ที่ห่างจากค่าฐาน ค่าที่เกิน ±5 แสดงเป็น < −5 หรือ > +5')}</p>
                      <div className="cc-table-wrap" role="region" aria-label={t('ตารางตัวชี้วัดย่อย')} tabIndex={0}>
                        <table className="cc-table">
                          <thead><tr><th scope="col">{t('เกม')}</th><th scope="col">{t('ตัวชี้วัด')}</th><th scope="col" className="cc-num">{t('z ล่าสุด')}</th><th scope="col">{t('เทียบกับค่าฐาน')}</th></tr></thead>
                          <tbody>
                            {indicators.map((m) => {
                              const last = m.points.filter((q) => !q.inBaseline).at(-1);
                              const tone = !last || last.z === 0 ? 'var(--cc-muted)' : last.z > 0 ? 'var(--cc-green)' : 'var(--cc-red)';
                              return (
                                <tr key={`${m.game}:${m.key}`}>
                                  <td>{t(gameName(m.game))}</td>
                                  <td>{t(INDICATOR_TH[m.key] ?? m.key)}</td>
                                  <td className="cc-num"><b>{last ? (last.z < -5 ? '< −5' : last.z > 5 ? '> +5' : (last.z > 0 ? '+' : '') + last.z.toFixed(1)) : '-'}</b></td>
                                  <td style={{ color: tone, fontWeight: 600 }}>
                                    {t(!last ? 'ยังไม่มีค่าฐาน' : last.z > 0 ? 'ดีกว่าค่าฐาน' : last.z < 0 ? 'แย่กว่าค่าฐาน' : 'เท่ากับค่าฐาน')}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                </>
              );
            })()}
        </section>

        <section className="cc-rp-research-part" aria-labelledby="rp-dt">
          <h3 id="rp-dt" className="cc-dh-h3">{t('ระดับความยากที่หาเจอได้สม่ำเสมอ')}</h3>
          <p className="cc-muted">{t('ค่าความยากสูงสุดที่ผู้ป่วยหาจุดต่างเจอได้อย่างน้อย 80% (ไม่ใช้ตัวช่วย) จาก 10 รอบล่าสุด ใช้ดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย')}</p>
          {dtErr ? <p className="cc-muted">{t(dtErr)}</p>
            : !dt ? <Loading />
            : dt.points.every((q) => q.threshold === null) ? <p className="cc-muted">{t(dt.points.some((q) => q.sessions >= 3) ? 'ยังไม่มีช่วงความยากที่หาเจอได้อย่างน้อย 80% จาก 10 รอบล่าสุด' : 'ยังไม่มีข้อมูลพอ ต้องเล่นจับผิดภาพอย่างน้อย 3 รอบ')}</p>
            : <ThresholdLine points={dt.points.map((q) => { const [, m, d] = q.weekStart.split('-').map(Number); return { label: `${d} ${t(MONTHS[m - 1])}`, value: q.threshold }; })} />}
        </section>
      </div>
    </details>
  );
}
