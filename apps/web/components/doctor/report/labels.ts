import { DOMAINS, GAMES, type DetailKey, type DomainKey, type DomainState } from '@cognicare/shared';
import { MONTHS } from '../../../lib/format';
import { msg, type useLang } from '../../../lib/i18n';

export type T = ReturnType<typeof useLang>['t'];
/** Day and short month in Bangkok time, so both languages show the same day. */
export const short = (d: Date, t: T) => { const b = new Date(d.getTime() + 7 * 3_600_000); return `${b.getUTCDate()} ${t(MONTHS[b.getUTCMonth()])}`; };
export const utcIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const fmt1 = (n: number) => String(Math.round(n * 10) / 10);
export const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;
export const domainTh = (key: DomainKey) => DOMAINS.find((d) => d.key === key)?.th ?? key;

/** Same arrows as the alerts; the word is always beside the mark. */
export const STATE: Record<DomainState, { mark: string; label: string }> = {
  below: { mark: '▼', label: msg('ต่ำกว่าปกติของตัวเอง') },
  above: { mark: '▲', label: msg('สูงกว่าปกติของตัวเอง') },
  near: { mark: '●', label: msg('ใกล้เคียงเดิม') },
  none: { mark: '○', label: msg('ยังไม่มีค่าเทียบ') },
};

export const DETAIL: Record<DetailKey, string> = {
  tap_accuracy: msg('ความแม่นยำการแตะ'),
  differences_found: msg('จุดต่างที่หาเจอ'),
  mean_find_ms: msg('เวลาหาเจอต่อจุด'),
  idle_count: msg('หยุดนิ่งนานระหว่างเล่น'),
  game_score: msg('คะแนนเกม (เต็ม 100)'),
  oneback_accuracy: msg('ตอบถูก'),
  oneback_mean_rt_ms: msg('เวลาตอบเฉลี่ย'),
};
