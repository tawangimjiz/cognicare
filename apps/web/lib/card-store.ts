// The card URL holds a live login token: keep it only in this tab, tied to who issued it and which issue it was.
export interface StoredCard { url: string; issuedAt: string; issuedBy: string }

const PREFIX = 'cc.card.';

export const cardStore = {
  save(patientId: string, card: StoredCard) {
    try { sessionStorage.setItem(PREFIX + patientId, JSON.stringify(card)); } catch { /* ignore */ }
  },
  load(patientId: string): StoredCard | null {
    try {
      const c = JSON.parse(sessionStorage.getItem(PREFIX + patientId) ?? 'null') as Partial<StoredCard> | null;
      return c && typeof c.url === 'string' && typeof c.issuedAt === 'string' && typeof c.issuedBy === 'string'
        ? { url: c.url, issuedAt: c.issuedAt, issuedBy: c.issuedBy }
        : null;
    } catch { return null; }
  },
  remove(patientId: string) {
    try { sessionStorage.removeItem(PREFIX + patientId); } catch { /* ignore */ }
  },
  /** On logout: a shared PC must not keep any card URL for the next person. */
  clearAll() {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k?.startsWith(PREFIX)) sessionStorage.removeItem(k);
      }
    } catch { /* ignore */ }
  },
};
