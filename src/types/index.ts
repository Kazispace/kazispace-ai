// User types
import type { NativeLanguage } from '@/lib/native-language';

// API path types: run `npm run gen:api` → src/types/api.generated.ts (from docs/openapi.json)

export interface ProfileCompletion {
  minimumComplete: boolean;
  missingMinimum: string[];
  overallPct: number;
  minimumFieldsCompleted: number;
  minimumFieldsTotal: number;
}

/** KAZI-1691: the answer language a user forced; `null` = not chosen (the backend default, English). */
export type SearchAnswerLanguage = 'en' | 'zh';

/** KAZI-1691: the user's saved search choices. `deep` defaults to on when never set. */
export interface SearchPrefs {
  deep: boolean;
  answerLanguage: SearchAnswerLanguage | null;
}

export interface User {
  /** The API's internal key. ⛔ Never shown to the user (kazispace-ui Me 0.5): show `userNo`. */
  id: string;
  /** KAZI-1750: the user number to show, `^[cg]\d{9}$` (e.g. "c483920175"); `null` = the account has none yet. */
  userNo?: string | null;
  displayName: string;
  email?: string;
  phone?: string;
  country?: string;
  primaryLocale?: string;
  careerGoal?: string;
  targetRole?: string;
  englishLevel?: string;
  /** Profile native language; `null` = Not set. */
  nativeLanguage?: NativeLanguage | null;
  weeklyHoursBudget?: number | null;
  currentStatus?: string;
  education?: string;
  experience?: string;
  profileCompletion?: ProfileCompletion;
  /** KAZI-1436: the user's own birth year-month, `"YYYY-MM"`; `null` = not filled in. */
  birthYearMonth?: string | null;
  /** KAZI-1436: derived by the backend; `null` = not filled in. */
  ageBand?: 'under_14' | '14_17' | 'adult' | null;
  /** KAZI-1436: true while the birth year-month is empty — the web asks once. */
  needsAge?: boolean;
  /** KAZI-1436: IANA zone the backend holds for this user; `null` = the region's audience zone. */
  timeZone?: string | null;
  /** KAZI-1691: `preferences.search` from GET /me (Search Cap defaults §4). */
  searchPrefs?: SearchPrefs;
  /** KAZI-1691: the optimistic-lock stamp PATCH /me needs with any `preferences` write. */
  preferencesUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// Auth types
export interface AuthState {
  token: string | null;
  user: User | null;
  isLoggedIn: boolean;
}

// Chat types
import type { ChatNextAction } from './chat-envelope';

export interface ReferralPayload {
  agentId: string;
  reason: string;
  dismissed?: boolean;
}

export type { SpaceNudgePayload } from '@/lib/spaces/space-nudge';

export type { ChatNextAction, LocalizedLabel, ParsedAssistantEnvelope, AssistantWorkflow, WorkflowStep, WorkflowStepStatus } from './chat-envelope';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** KAZI-580 — older history row waiting for scroll hydrate. */
  contentPending?: boolean;
  timestamp: string;
  sessionId: string;
  intent?: string;
  /** `queued`: typed while offline, sends when back online (D16). */
  status?: 'sending' | 'sent' | 'failed' | 'queued';
  /** Busy (LLM_BUSY): epoch ms when "Try again" becomes active. */
  retryAt?: number;
  referral?: ReferralPayload;
  spaceNudge?: import('@/lib/spaces/space-nudge').SpaceNudgePayload;
  nextActions?: ChatNextAction[];
  /** Research sources from citation_list custom_component (KAZI-223). */
  citations?: import('@/lib/clinic/citation-list').CitationItem[];
  /** Search capability for chip / short-answer density (KAZI-234). */
  capabilityId?: import('@/lib/clinic/search-capability').SearchCapabilityId;
  /** Bound playbook id from BE meta (tooltip only). */
  playbookId?: string | null;
  /**
   * Waiting-copy hint while the assistant placeholder is empty (KAZI-233).
   * Cleared when the reply arrives.
   */
  pendingCapability?: 'web_search' | 'research';
  workflow?: import('./chat-envelope').AssistantWorkflow;
  /** assistant_response.meta (e.g. recommended_strategy_id for KAZI-400). */
  assistantMeta?: Record<string, unknown>;
  /** english_tutor Cap custom_components (KAZI-502). */
  customComponents?: import('@/types/english-tutor-envelope').EnglishTutorEnvelopeComponent[];
  streamComplete?: boolean;
  /**
   * Persisted `chat_messages.id` from BE (KAZI-254).
   * Local optimistic ids stay on `id` until history merge; feedback uses this.
   */
  serverMessageId?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

// Credits types
export interface CreditBalance {
  cvCredits: number;
  interviewCredits: number;
}

export interface BillingSummary {
  credits?: {
    balance?: number;
    by_bucket?: Record<string, number>;
  };
  entitlements?: unknown[];
}

export interface CurrentPlan {
  plan_type?: string;
  is_locked?: boolean;
  summary?: {
    title?: string;
    days_total?: number;
    days_completed?: number;
  };
  upgrade_hint?: string;
}

export interface LedgerEntry {
  id: string;
  type: 'cv_consume' | 'interview_consume' | 'cv_recharge' | 'interview_recharge' | 'welcome_gift' | 'pro_recharge';
  amount: number;
  description?: string;
  price?: number;
  createdAt: string;
}

// Subscription types
export interface Subscription {
  plan: 'free' | 'pro' | 'sprint';
  expiresAt?: string;
  sprintDays?: number;
}

// API response types
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  errorCode?: string;
  /** HTTP status when success is false (KAZI-186 / LLM_BUSY). */
  status?: number;
  /**
   * The server's `detail` object of a refusal, when it sent one: a refusal can carry more than its code
   * (KAZI-1603: `mc_group_limit` names the group in the way).
   */
  errorDetail?: Record<string, unknown>;
  /**
   * Parsed `Retry-After` seconds when present on error responses only.
   * Prefer `parseRetryAfterSeconds` — delay-seconds or HTTP-date.
   */
  retryAfter?: number;
  /**
   * True on a `NETWORK_ERROR` when the transport already called fetch() twice (a read's network error or
   * time-out). Absent when it called it once: a write, or a read whose body failed after the response came.
   */
  retried?: boolean;
}

export interface OtpRequestResponse {
  success: boolean;
  message?: string;
}

export interface OtpVerifyResponse {
  success: boolean;
  token: string;
  user: User;
  home_api_base?: string;
  data_region?: 'cn-mainland' | 'global';
  directory_version?: number;
}

export interface TelegramWebappResponse {
  access_token: string;
  token_type: string;
  user_id: number;
  is_new_user: boolean;
  expires_in: number;
  home_api_base?: string;
  data_region?: 'cn-mainland' | 'global';
  directory_version?: number;
}

// Agent Hub types (API Spec §13)
export interface ActiveAgentState {
  active_agent: string | null;
  session_id: string | null;
  master_session_id?: string | null;
  activated_at?: string;
  context_module?: string | null;
  resumed?: boolean;
}

export interface ActivateAgentResponse {
  agent_id: string;
  session_id: string;
  master_session_id?: string;
  resumed?: boolean;
  greeting: string;
  next_actions?: ChatNextAction[];
  response?: {
    text?: string;
    next_actions?: ChatNextAction[];
    meta?: AgentChatMeta;
  };
  meta?: AgentChatMeta;
  context_summary?: {
    master_messages_passed?: number;
    profile_fields_shared?: string[];
  };
}

export interface DeactivateAgentResponse {
  deactivated_agent: string;
  return_message: string;
  session_summary?: {
    duration_minutes?: number;
    messages_exchanged?: number;
    artifacts_created?: string[];
  };
}

export interface ExitAgentSessionResponse extends DeactivateAgentResponse {
  status?: 'already_exited';
  agent_id?: string;
  session_id?: string | null;
}

export type OpenAgentSessionOptions = {
  master_session_id?: string;
  handoff_message?: string;
  /** Lifecycle-Park: clear parked / resume Current (sessions/open). */
  space_id?: string;
};

export type NewAgentSessionOptions = OpenAgentSessionOptions & {
  confirm_abandon?: boolean;
};

/**
 * `meta` on an agent reply. ❌ Former: also the CV builder's preview / diff / document id and the
 * mock interview's session patch and question counters (KAZI-1564 removed both agents).
 */
export interface AgentChatMeta {
  pipeline_state?: string;
  error_code?: string;
  paywall_source?: string;
  event?: string;
}

export interface AgentChatResponse {
  message_id?: string;
  agent_id?: string;
  session_id?: string;
  exited?: boolean;
  exited_agent?: string;
  exit_reason?: string;
  suggested_next_steps?: string[];
  pending_transition?: {
    kind?: string;
    from_agent_id?: string;
    to_agent_id?: string;
    prompt?: string;
    trigger_message_id?: string;
    confirm_action?: { activate_agent?: string };
    cancel_action?: { continue_agent?: string };
  };
  response?: {
    text?: string;
    next_actions?: ChatNextAction[];
    meta?: AgentChatMeta;
  };
  meta?: AgentChatMeta;
  reply?: string;
  credits_consumed?: number;
  idempotent_replay?: boolean;
}

export interface AgentSessionSummary {
  session_id: string;
  agent_id: string;
  status: 'active' | 'exited' | string;
  pipeline_state?: string | null;
  title: string;
  created_at?: string | null;
  updated_at?: string | null;
  /**
   * KAZI-269 / Lifecycle-Park: Current session yielded to Clinic/delivery.
   * Still `status=active`; not a separate status enum.
   */
  parked?: boolean;
  /** When present, delivery sessions are never treated as Park UI targets. */
  lifecycle_kind?: 'interactive' | 'delivery';
}

export interface AgentSessionsListResponse {
  sessions: AgentSessionSummary[];
}

export interface AgentMessagesResponse {
  session_id: string;
  agent_id: string;
  status?: string;
  pipeline_state?: string | null;
  messages: ChatMessage[];
  has_more?: boolean;
}

export type {
  NextBestActionItem,
  NextBestActionResponse,
} from './nba';

export type {
  EnglishAssessmentCompleteResult,
  EnglishAssessmentItem,
  EnglishAssessmentSession,
  EnglishAssessmentVariant,
  EnglishCareerGoal,
  EnglishCtaHint,
  EnglishCtaType,
  EnglishDimensionKey,
  EnglishDimensionScore,
  EnglishDimensions,
  EnglishOnboardingRequest,
  EnglishProfile,
  EnglishProfileDelta,
  EnglishProfileHistory,
  EnglishProfileHistoryItem,
  EnglishProfileStatus,
  EnglishProfileTags,
  EnglishProficiencySummary,
  EnglishSelfAssessedBand,
  EnglishSessionStatus,
  EnglishTrainingFeedback,
  EnglishTrainingSession,
} from './english-profile';

export {
  DEFAULT_ENGLISH_SCENARIO_ID,
  ENGLISH_DIMENSION_ORDER,
} from './english-profile';
