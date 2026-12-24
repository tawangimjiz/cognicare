import type { StreamEventType } from './game-bridge';
import type { Baseline, ZPoint } from './baseline';
import type { IdentityCounts, IdentityView } from './identity';
export type Role = 'patient' | 'caregiver' | 'doctor';
export type DomainKey = 'complex_attention' | 'executive_function' | 'perceptual_motor' | 'language' | 'learning_memory' | 'social_cognition';
export type LegacyDomainKey = 'focus' | 'speed' | 'direction' | 'memory' | 'mood';
export type GameSlug = 'spot' | 'oneback' | 'maze';
export type SessionStatus = 'in_progress' | 'completed' | 'timed_out' | 'out_of_mistakes' | 'abandoned';
export type TrendDirection = 'improving' | 'stable' | 'declining';
export type PatientStatus = 'watch' | 'improving' | 'stable' | 'new';

export interface AccessibilitySettings { notif: boolean; sound: boolean; largeText: boolean }
/** canExportResearch: doctor granted research CSV export via CLI (user:research) */
export interface UserDto { id: string; role: Role; fullName: string; email: string | null; languagePref: string; settings: AccessibilitySettings | null; canExportResearch: boolean }
export interface RegisterBody { email: string; password: string /* min 8 */; fullName: string; role: 'caregiver' }
export interface LoginBody { email: string; password: string }
export interface AuthResponse { accessToken: string; user: UserDto }

export interface PatientPinLoginBody { hn: string; pin: string }
export interface PatientCardLoginBody { token: string }
/** hnLast4 is null for caregivers */
export interface CredentialsStatus {
  hasHn: boolean; hnLast4: string | null; hasPin: boolean; pinUpdatedAt: string | null;
  cardActive: boolean; cardIssuedAt: string | null; locked: boolean; lockedUntil: string | null;
}
export interface IssueCardResponse { cardUrl: string; issuedAt: string }

export type ConsentType = 'gameplay_data' | 'research' | 'camera_identity';
export interface ConsentState { active: boolean; version: string; consentedAt: string }
/** research and camera are optional and independent of gameplay; they never gate play */
export interface ConsentStatus { gameplay: ConsentState | null; currentVersion: string; research: ConsentState | null; researchVersion: string; camera: ConsentState | null; cameraVersion: string }
export type ResearchDataset = 'sessions' | 'assessments';
export interface ConsentRecord {
  id: string; type: ConsentType; version: string; consentedAt: string;
  consentedBy: { id: string; name: string; role: Role };
  revokedAt: string | null; revokedBy: { id: string; name: string } | null;
}
export interface AuditEntry { at: string; actorName: string | null; actorRole: Role | null; action: string }
export interface CreatePatientBody { fullName: string; hn: string; dateOfBirth?: string; caregiverEmail?: string; relationship?: string; paperConsent?: boolean }

export interface GameDto { id: GameSlug; name: string; domain: DomainKey; ready: boolean }

/** 1=easy 2=medium 3=hard 4=2-back 5=3-back */
export type Tier = 1 | 2 | 3 | 4 | 5;
export interface StartSessionBody { gameId: GameSlug; tier: Tier; clientVersion?: string }
export interface StartSessionResponse { sessionId: string; startedAt: string }
export interface ScoreInput { domain: DomainKey | LegacyDomainKey; rawScore: number; errorRate?: number /*0..1*/; meanReactionTimeMs?: number }
export interface SessionEventInput { type: string; at: string /*ISO*/; tMs?: number; x?: number; y?: number; spotId?: number; reactionTimeMs?: number; data?: Record<string, unknown> }
export interface StreamEventInput { clientEventId: string; type: StreamEventType; tMs: number; x?: number; y?: number; spotId?: number; reactionTimeMs?: number; data?: Record<string, unknown> }
export interface SessionEventsBody { events: StreamEventInput[] }
export interface SessionEventsResponse { accepted: number }
export interface EndSessionBody { status: Exclude<SessionStatus, 'in_progress'>; totalDurationMs: number; scores: ScoreInput[] /*1..6, 0 only when abandoned*/; events?: SessionEventInput[] /*<=500*/; metrics?: Record<string, unknown> /*object, <=32KB, depth<=4*/; identity?: IdentityCounts }
export interface SessionScoreDto { domain: DomainKey; rawScore: number; normalizedScore: number; errorRate: number | null; meanReactionTimeMs: number | null }
export interface SessionDto { id: string; gameId: GameSlug; tier: number; status: SessionStatus; startedAt: string; endedAt: string | null; totalDurationMs: number | null; score: number /*mean normalized, 0 if none*/; scores: SessionScoreDto[]; /** camera check result: doctor/caregiver responses only, never sent to the patient */ identity?: IdentityView }
export interface ResultsResponse { items: SessionDto[] }

export interface DomainProgress { domain: DomainKey; current: number /*avg last 7d*/; baseline: number /*avg first 7d of history*/; changePct: number; series: number[] /*30 daily values, carry-forward*/; trend: TrendDirection | null }
export interface ProgressResponse {
  patientId: string; status: PatientStatus;
  domains: DomainProgress[];            // 6 items, DOMAINS order
  sparkline: number[];                  // 7 weekly overall averages, oldest first
  today: { score: number; scoreChangePct: number | null; minutes: number; games: number };
  streakDays: number; totalSessions: number;
  best: DomainKey | null; weakest: DomainKey | null; lastSessionAt: string | null;
  badgeStats: BadgeStats;
}
/** Cumulative or best values from completed sessions, so a badge once earned stays earned. */
export interface BadgeStats {
  spotSessions: number; onebackSessions: number;
  gamesTried: GameSlug[];               // GAMES order
  fullGoalDays: number;                 // Bangkok days with >= DAILY_GOAL completed sessions (the calendar's rule)
  bestStreak: number;                   // longest run of consecutive days with >= 1 completed session
  totalMinutes: number;                 // whole minutes, rounded down
}
export interface CalendarDay { date: string /*YYYY-MM-DD, Asia/Bangkok*/; games: number }
export interface CalendarResponse { month: string /*YYYY-MM*/; days: CalendarDay[] /*only days with >=1 completed session, ascending*/ }
export interface DifficultyThresholdPoint { weekStart: string /*Bangkok Monday, YYYY-MM-DD*/; threshold: number | null; sessions: number }
export interface DifficultyThresholdResponse { formulaVersion: 'v2'; points: DifficultyThresholdPoint[] }
export interface BaselineTrendMetric {
  game: GameSlug; key: string; domain: DomainKey; kind: 'domain_score' | 'indicator'; higherIsBetter: boolean;
  baseline: Baseline | null; points: ZPoint[] /*chronological; empty while baseline is null*/;
  values: { sessionId: string; at: string; value: number }[] /*chronological; every scored session, baseline or not*/;
}
export interface BaselineTrendResponse {
  config: { baselineSessions: number; alertZ: number; alertConsecutive: number };
  metrics: BaselineTrendMetric[];
}
export interface PatientSummary {
  id: string; fullName: string; age: number | null; status: PatientStatus;
  lastSessionAt: string | null; sessionsToday: number; avgScore: number | null;
  sparkline: number[]; baseline: number[] /*6*/; current: number[] /*6*/;
  playDays14: string[] /*Bangkok YYYY-MM-DD in the last 14 days (today included) with >=1 completed/timed_out/out_of_mistakes session, ascending*/;
  latestAssessment: LatestAssessment | null;
}
export const ASSESSMENT_TOOLS = ['MoCA-Thai', 'TMSE', 'MMSE-Thai', 'other'] as const;
export type AssessmentTool = (typeof ASSESSMENT_TOOLS)[number];
/** Fixed full score of the known tools; `other` must send maxScore. */
export const ASSESSMENT_MAX_SCORE: Record<Exclude<AssessmentTool, 'other'>, number> = { 'MoCA-Thai': 30, TMSE: 30, 'MMSE-Thai': 30 };
export const ASSESSMENT_NOTE_MAX = 500;
export interface LatestAssessment { tool: AssessmentTool; score: number; maxScore: number; assessedAt: string /*YYYY-MM-DD*/ }
export interface CreateAssessmentBody { tool: AssessmentTool; score: number; maxScore?: number; assessedAt: string /*YYYY-MM-DD, not after today (Bangkok)*/; note?: string }
/** canDelete: the viewer created it less than 24 h ago */
export interface AssessmentDto extends LatestAssessment { id: string; note: string | null; assessorName: string | null; createdAt: string; canDelete: boolean }
/** Messages from family: a linked caregiver or the assigned doctor writes, the patient sees the latest on the home page. */
export const CHEER_MAX = 140;
export const CHEER_SHOW_DAYS = 14;
export interface CreateCheerBody { text: string /*trimmed 1..CHEER_MAX*/ }
/** mine: the viewer wrote it (only the author can delete) */
export interface CheerDto { id: string; text: string; authorName: string; createdAt: string; mine: boolean }
/** GET /cheers/me: the latest from the last CHEER_SHOW_DAYS days, or null */
export interface MyCheer { text: string; authorName: string; at: string }
export interface AlertDto { id: string; patientId: string; patientName: string; kind: 'declining' | 'inactive' | 'improving'; critical: boolean; text: string; at: string; domain?: DomainKey; game?: GameSlug; days?: number }
export interface ActivityDto { patientName: string; gameId: GameSlug; score: number; at: string }
export interface AlertsResponse { alerts: AlertDto[]; activity: ActivityDto[] /*latest 10 completed sessions*/ }
export interface ReportResponse { patient: PatientSummary; from: string; to: string; progress: ProgressResponse; sessions: SessionDto[] }
export interface LeaderboardResponse { gameId: GameSlug; top: { rank: number; score: number; isMe: boolean }[]; me: { rank: number; score: number } | null }
export interface ApiError { statusCode: number; message: string | string[]; error?: string }
