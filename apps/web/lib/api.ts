import { CURRENT_CAMERA_CONSENT_VERSION, CURRENT_CONSENT_VERSION, CURRENT_RESEARCH_CONSENT_VERSION } from '@cognicare/shared';
import type {
  ActivityDto, AlertsResponse, BaselineTrendResponse, CalendarResponse, DifficultyThresholdResponse, AuthResponse, EndSessionBody, GameDto, GameSlug, LeaderboardResponse, LoginBody,
  PatientSummary, PatientStatus, ProgressResponse, RegisterBody, ReportResponse, ResultsResponse, SessionDto,
  StartSessionBody, StartSessionResponse, UserDto, AccessibilitySettings, SessionEventsBody, SessionEventsResponse,
  AssessmentDto, AuditEntry, CheerDto, MyCheer, ResearchDataset, ConsentRecord, CreateAssessmentBody, ConsentStatus, CreatePatientBody, CredentialsStatus, IssueCardResponse,
} from '@cognicare/shared';
import { cardStore } from './card-store';

export type { ActivityDto };

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
const TOKEN_KEY = 'cognicare.token';
const EXPIRED_KEY = 'cognicare.expired';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

// ponytail: token in localStorage is XSS-exposed; move to an httpOnly cookie via a Next route handler before production
export const tokenStore = {
  get: (): string | null => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set: (t: string) => { try { localStorage.setItem(TOKEN_KEY, t); sessionStorage.removeItem(EXPIRED_KEY); } catch { /* ignore */ } },
  // Every sign-out path (logout, 401, role mismatch) goes through here, so card URLs go with the token.
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } cardStore.clearAll(); },
};

/** Set when the server ended a sign-in by itself, so the login page can say why the person is there. Cleared by the next sign-in. */
export const signedOutByServer = (): boolean => { try { return sessionStorage.getItem(EXPIRED_KEY) !== null; } catch { return false; } };

type ReqOpts = { noRedirect?: boolean; signal?: AbortSignal };

async function req<T>(method: string, path: string, body?: unknown, opts: ReqOpts = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: opts.signal,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !opts.noRedirect) {
      tokenStore.clear();
      // the public front page stays open: an old sign-in there is nothing to interrupt
      if (typeof window !== 'undefined' && location.pathname !== '/' && !location.pathname.startsWith('/login')) {
        try { sessionStorage.setItem(EXPIRED_KEY, '1'); } catch { /* ignore */ }
        location.assign(location.pathname.startsWith('/doctor') ? '/login?role=doctor' : '/login');
      }
    }
    const m = data?.message;
    throw new ApiError(res.status, Array.isArray(m) ? m.join(', ') : m ?? res.statusText, typeof data?.code === 'string' ? data.code : undefined);
  }
  return data as T;
}

const qs = (o: Record<string, string | number | undefined>) => {
  const p = Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return p.length ? `?${p.join('&')}` : '';
};

export const api = {
  login: (b: LoginBody) => req<AuthResponse>('POST', '/auth/login', b, { noRedirect: true }),
  register: (b: RegisterBody) => req<AuthResponse>('POST', '/auth/register', b, { noRedirect: true }),
  logout: () => req<void>('POST', '/auth/logout', undefined, { noRedirect: true }),
  me: () => req<UserDto>('GET', '/auth/me'),
  user: (id: string) => req<UserDto>('GET', `/users/${id}`),
  updateSettings: (s: Partial<AccessibilitySettings>) => req<UserDto>('PATCH', '/users/me/settings', s),
  games: () => req<GameDto[]>('GET', '/games'),
  startSession: (b: StartSessionBody) => req<StartSessionResponse>('POST', '/sessions', b),
  endSession: (id: string, b: EndSessionBody, opts?: ReqOpts) => req<SessionDto>('PUT', `/sessions/${id}`, b, opts),
  sendEvents: (id: string, b: SessionEventsBody, opts?: ReqOpts) => req<SessionEventsResponse>('POST', `/sessions/${id}/events`, b, opts),
  results: (userId: string, limit = 20) => req<ResultsResponse>('GET', `/results/${userId}${qs({ limit })}`),
  progress: (userId: string) => req<ProgressResponse>('GET', `/progress/${userId}`),
  difficultyThreshold: (userId: string) => req<DifficultyThresholdResponse>('GET', `/progress/${userId}/difficulty-threshold`),
  baselineTrend: (userId: string) => req<BaselineTrendResponse>('GET', `/progress/${userId}/baseline-trend`),
  calendar: (userId: string, month: string) => req<CalendarResponse>('GET', `/progress/${userId}/calendar${qs({ month })}`),
  patients: (f: { status?: PatientStatus; q?: string } = {}) => req<PatientSummary[]>('GET', `/patients${qs(f)}`),
  alerts: () => req<AlertsResponse>('GET', '/alerts'),
  report: (userId: string, f: { from?: string; to?: string } = {}) => req<ReportResponse>('GET', `/report/${userId}${qs(f)}`),
  leaderboard: (gameId: GameSlug) => req<LeaderboardResponse>('GET', `/leaderboard/${gameId}`),
  patientPinLogin: (hn: string, pin: string) => req<AuthResponse>('POST', '/auth/patient/pin', { hn, pin }, { noRedirect: true }),
  patientCardLogin: (token: string) => req<AuthResponse>('POST', '/auth/patient/card', { token }, { noRedirect: true }),
  credentials: (id: string) => req<CredentialsStatus>('GET', `/patients/${id}/credentials`),
  setPin: (id: string, pin: string) => req<void>('PUT', `/patients/${id}/pin`, { pin }),
  issueCard: (id: string) => req<IssueCardResponse>('POST', `/patients/${id}/card`),
  revokeCard: (id: string) => req<void>('DELETE', `/patients/${id}/card`),
  setHn: (id: string, hn: string) => req<void>('PUT', `/patients/${id}/hn`, { hn }),
  patientAudit: (id: string, limit?: number) => req<AuditEntry[]>('GET', `/patients/${id}/audit${qs({ limit })}`),
  assessments: (id: string) => req<AssessmentDto[]>('GET', `/patients/${id}/assessments`),
  createAssessment: (id: string, b: CreateAssessmentBody) => req<AssessmentDto>('POST', `/patients/${id}/assessments`, b),
  deleteAssessment: (id: string, aid: string) => req<void>('DELETE', `/patients/${id}/assessments/${aid}`),
  cheers: (id: string) => req<CheerDto[]>('GET', `/patients/${id}/cheers`),
  sendCheer: (id: string, text: string) => req<CheerDto>('POST', `/patients/${id}/cheers`, { text }),
  deleteCheer: (id: string, cid: string) => req<void>('DELETE', `/patients/${id}/cheers/${cid}`),
  // an empty body (no message in the last 14 days) reads as null
  myCheer: () => req<MyCheer | null>('GET', '/cheers/me'),
  createPatient: (b: CreatePatientBody) => req<{ patientId: string }>('POST', '/patients', b),
  consentMe: () => req<ConsentStatus>('GET', '/consents/me'),
  grantConsent: (version: string) => req<void>('POST', '/consents/me', { type: 'gameplay_data', version }),
  revokeConsentMe: () => req<void>('DELETE', '/consents/me/gameplay_data'),
  grantResearchConsent: () => req<void>('POST', '/consents/me', { type: 'research', version: CURRENT_RESEARCH_CONSENT_VERSION }),
  revokeResearchConsentMe: () => req<void>('DELETE', '/consents/me/research'),
  grantCameraConsent: () => req<void>('POST', '/consents/me', { type: 'camera_identity', version: CURRENT_CAMERA_CONSENT_VERSION }),
  revokeCameraConsentMe: () => req<void>('DELETE', '/consents/me/camera_identity'),
  patientConsents: (id: string) => req<ConsentRecord[]>('GET', `/patients/${id}/consents`),
  recordPaperConsent: (id: string) => req<void>('POST', `/patients/${id}/consents`, { type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, paperSigned: true }),
  revokeConsentFor: (id: string) => req<void>('DELETE', `/patients/${id}/consents/gameplay_data`),
};

/** Research CSV (bearer token from localStorage, so fetch + blob instead of a plain link). Saves the file in the browser. */
export async function downloadResearchCsv(dataset: ResearchDataset): Promise<void> {
  const token = tokenStore.get();
  const res = await fetch(`${BASE}/research/export.csv?dataset=${dataset}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `cognicare-research-${dataset}.csv`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
