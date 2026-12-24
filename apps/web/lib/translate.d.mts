export type Lang = 'th' | 'en';

export type Vars = Record<string, string | number>;
export type Entry = string | { one: string; other: string };
type T = (text: string, vars?: Vars) => string;

export const LANG_KEY: string;
export const MONTHS: string[];
export function msg(text: string): string;
export function translate(table: Record<string, Entry>, lang: Lang, text: string, vars?: Vars): string;
export function readLang(getStorage: () => Storage): Lang;
export function formatDate(t: T, lang: Lang, d: Date | string): string;
export function relativeDay(t: T, lang: Lang, d: Date | string, now: Date): string;
export function thaiDate(t: T, lang: Lang, iso: string): string;
