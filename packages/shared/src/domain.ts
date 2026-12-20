import type { DomainKey, LegacyDomainKey, GameSlug, PatientStatus } from './api-types';

export interface DomainDef { key: DomainKey; th: string; color: string; icon: string }
export interface GameDef { id: GameSlug; name: string; domainIdx: number; icon: string; ready: boolean; ai: boolean }
export interface StatusMeta { color: string; bg: string; icon: string; label: string }

/** Order matters: DB domain_id = index + 1. */
export const DOMAINS: DomainDef[] = [
  { key: 'complex_attention', th: 'สมาธิและความใส่ใจ', color: '#1A56DB', icon: 'target' },
  { key: 'executive_function', th: 'การคิดวางแผนและความจำขณะทำงาน', color: '#0E7490', icon: 'bolt' },
  { key: 'perceptual_motor', th: 'การรับรู้มิติและการเคลื่อนไหว', color: '#B45309', icon: 'compass' },
  { key: 'language', th: 'ภาษา', color: '#7C3AED', icon: 'message' },
  { key: 'learning_memory', th: 'การเรียนรู้และความจำ', color: '#0F766E', icon: 'brain' },
  { key: 'social_cognition', th: 'การรับรู้ทางสังคม', color: '#BE185D', icon: 'smile' },
];

export const LEGACY_DOMAIN_ALIASES: Record<LegacyDomainKey, DomainKey> = {
  focus: 'complex_attention',
  speed: 'executive_function',
  direction: 'perceptual_motor',
  memory: 'learning_memory',
  mood: 'social_cognition',
};

export const ACCEPTED_DOMAIN_KEYS: readonly string[] = [...DOMAINS.map((d) => d.key), ...Object.keys(LEGACY_DOMAIN_ALIASES)];

/** Resolve a current or legacy domain key to the current key; null if unknown. */
export function resolveDomainKey(k: string): DomainKey | null {
  if (DOMAINS.some((d) => d.key === k)) return k as DomainKey;
  return Object.prototype.hasOwnProperty.call(LEGACY_DOMAIN_ALIASES, k) ? LEGACY_DOMAIN_ALIASES[k as LegacyDomainKey] : null;
}

/** Game-specific DSM-5 aliases (Phase 4 re-map): checked before the generic legacy aliases. */
const GAME_DOMAIN_ALIASES: Partial<Record<GameSlug, Record<string, DomainKey>>> = {
  spot: { memory: 'perceptual_motor', learning_memory: 'perceptual_motor' },
  oneback: { focus: 'executive_function', complex_attention: 'executive_function' },
};

/** Resolve a domain key sent by a game, applying that game's aliases first; null if unknown. */
export function gameDomainKey(game: GameSlug, key: string): DomainKey | null {
  const aliases = GAME_DOMAIN_ALIASES[game];
  return aliases && Object.prototype.hasOwnProperty.call(aliases, key) ? aliases[key] : resolveDomainKey(key);
}

export const GAMES: GameDef[] = [
  { id: 'spot', name: 'จับผิดภาพ', domainIdx: 0, icon: 'brain', ready: true, ai: true },
  { id: 'oneback', name: 'One Back Task', domainIdx: 1, icon: 'target', ready: true, ai: true },
  { id: 'maze', name: 'เขาวงกต 3D', domainIdx: 2, icon: 'compass', ready: false, ai: false },
];

/** Thai labels for indicator keys (doctor report); fall back to the key when missing. */
export const INDICATOR_TH: Record<string, string> = {
  vigilance_decrement: 'ความแม่นยำที่ลดลงช่วงท้าย',
  inter_find_interval_slope: 'แนวโน้มเวลาที่ใช้หาแต่ละจุด',
  idle_count: 'จำนวนครั้งที่หยุดนิ่ง',
  idle_total_ms: 'เวลาหยุดนิ่งรวม',
  late_miss_ratio: 'สัดส่วนการแตะผิดช่วงท้าย',
  mean_find_ms: 'เวลาหาเจอต่อจุด',
  oneback_accuracy: 'ความแม่นยำ One Back',
  oneback_mean_rt_ms: 'เวลาตอบสนองเฉลี่ย',
  oneback_hit_rate: 'อัตราตอบถูกเมื่อเป็นภาพซ้ำ',
  oneback_false_alarm_rate: 'อัตราตอบผิดเมื่อไม่ใช่ภาพซ้ำ',
  oneback_d_prime: 'ค่า d′ (ความไวในการแยกแยะ)',
};

export const STATUS_META: Record<PatientStatus, StatusMeta> = {
  watch: { color: '#C0392B', bg: '#FDECEA', icon: 'alert', label: 'ต่ำกว่าค่าฐาน ควรติดตาม' },
  improving: { color: '#1E8F5E', bg: '#E9F8F0', icon: 'trendup', label: 'สูงกว่าค่าฐาน' },
  stable: { color: '#B4690E', bg: '#FDF3E4', icon: 'minuscircle', label: 'ใกล้เคียงค่าฐาน' },
  new: { color: '#52697A', bg: '#EEF2F3', icon: 'userplus', label: 'ยังไม่มีค่าฐาน' },
};

export const DAILY_GOAL = 3;
