/**
 * Scenario English (KAZI-1502): the client contract's shapes under `/api/v1/scenario`.
 *
 * Source: kazispace-ui `interfaces/openapi/client-api.json` (`Scenario*` schemas). Copied by hand, as
 * `types/radio-live.ts` is, because `api.generated.ts` comes from an older backend snapshot.
 */

export type ScenarioLevel = 'a2' | 'b1' | 'b2';

export interface ScenarioGoal {
  key: string;
  /** What to get done, shown to the learner (Chinese). */
  text: string;
}

export interface ScenarioExpression {
  text: string;
  /** The `key` of the goal this expression helps with. */
  goal: string;
}

export interface ScenarioCard {
  key: string;
  title_zh: string;
  title_en: string;
  level: ScenarioLevel;
  can_do: string;
  role_name: string;
  learner_role: string;
  goals: ScenarioGoal[];
  target_expressions: ScenarioExpression[];
  turns_max: number;
}

export type ScenarioResult = 'passed' | 'not_done' | 'cannot_judge';

/** The result in three steps, from the goals alone (scenario-english.md 0.11, Grade; KAZI-1582). */
export type ScenarioGrade = 'excellent' | 'good' | 'needs_work';

/** How the learner's last scene on a card came out (`GET scenario/home`, `last_results[card key]`). */
export interface ScenarioLastResult {
  result: ScenarioResult;
  /** Where it is not null the result badge shows the grade label. */
  grade?: ScenarioGrade | null;
  goals_met: number;
  goals_total: number;
  at: string;
}

export interface ScenarioAvailability {
  asr: boolean;
  tts: boolean;
  llm: boolean;
  /** KAZI-1539 (Scenario English 0.3, Covers): true ⇒ the small "AI" badge on scene covers. */
  aigc_label?: boolean;
}

/** A card on the scene list (`GET scenario/home`): the card plus its cover (KAZI-1539, D53). */
export interface ScenarioHomeCard extends ScenarioCard {
  /** Signed for 15 minutes; `null` ⇒ the fallback (also when the image fails to load). */
  cover_url?: string | null;
}

export interface ScenarioLimits {
  record_max_ms: number;
  chunk_max_ms: number;
  chunks_max: number;
  /** KAZI-1838: the server ends a turn by itself for pieces sent with `meta` `{"auto": true}`. */
  hands_free?: boolean;
}

export interface ScenarioHome {
  cards: ScenarioHomeCard[];
  last_results: Record<string, ScenarioLastResult>;
  sessions_left_today: number;
  availability: ScenarioAvailability;
  disclaimer_acked: boolean;
  open_session_id?: string | null;
  limits: ScenarioLimits;
  /**
   * Age rules (scenario-english.md 0.10, KAZI-1583): set for a user aged 14 to 17 who cannot practise right now
   * (`night` = rest hours, `daily_cap` = today's practice time is used up). `null` for everyone else.
   */
  age_gate?: ScenarioAgeGate | null;
  /** What to show while `age_gate` is set: the server's text, in the app's language. */
  age_gate_message?: string | null;
  /** Custom scenes (0.11): absent or `enabled` false ⇒ nothing of them is drawn. */
  custom?: ScenarioCustomHome | null;
}

/** The user's own scenes on `GET scenario/home` (scenario-english.md 0.11, Custom scenes; KAZI-1582). */
export interface ScenarioCustomHome {
  enabled: boolean;
  /** Newest first. */
  cards: ScenarioHomeCard[];
  drafts_left_today: number;
}

/** A setting to make a scene in (`GET scenario/custom/scenes`). */
export interface ScenarioCustomScene {
  key: string;
  title_zh: string;
  title_en: string;
  role_name: string;
  /** What the user might want to do there, to pick from. */
  situations: string[];
}

export interface ScenarioCustomScenes {
  scenes: ScenarioCustomScene[];
  levels: ScenarioLevel[];
  /** The longest `situation` the server takes, in characters. */
  situation_max?: number;
}

export interface ScenarioCustomDraftRequest {
  scene: string;
  situation: string;
  level: ScenarioLevel;
}

export interface ScenarioCustomTask {
  n: number;
  text: string;
}

export interface ScenarioCustomDraft {
  draft_id: string;
  scene: string;
  level: ScenarioLevel;
  title_zh?: string | null;
  title_en?: string | null;
  role_name?: string | null;
  learner_role?: string | null;
  tasks: ScenarioCustomTask[];
  pick_min: number;
  pick_max: number;
}

export interface ScenarioCustomCardResponse {
  card: ScenarioCard;
}

export type ScenarioAgeGate = 'night' | 'daily_cap';

export interface ScenarioStartRequest {
  request_id: string;
  card_key: string;
}

/** A line with its own audio: the role's opening and closing. */
export interface ScenarioOpeningSegment {
  seq: number;
  clip_id: string;
  text: string;
  audio_url?: string | null;
  duration_ms?: number | null;
  pending?: boolean;
}

export interface ScenarioSession {
  session_id: string;
  status: string;
  card: ScenarioCard;
  opening: ScenarioOpeningSegment[];
  limits: ScenarioLimits;
}

export type ScenarioEndReason = 'done_end' | 'user_end';

export type ScenarioNoticeKind = 'retry' | 'paused' | 'ended' | 'quota';

export interface ScenarioNotice {
  kind: ScenarioNoticeKind;
  code: string;
  /** Written by the server, in Chinese; shown exactly as sent. Never the learner's words. */
  text: string;
}

export interface ScenarioTurnSegment {
  seq: number;
  text: string;
  audio_url?: string | null;
  duration_ms?: number | null;
  /** True ⇒ `GET …/turns/{turn_id}` has its audio. */
  pending: boolean;
}

export type ScenarioTurnKind = 'reply' | 'final' | 'retry' | 'crisis' | 'ended';

export interface ScenarioTurn {
  turn_id: string;
  turn_no?: number | null;
  kind: ScenarioTurnKind;
  notice?: ScenarioNotice | null;
  segments: ScenarioTurnSegment[];
  final: boolean;
  /** The learner spoke Chinese this turn. */
  used_chinese: boolean;
  /** On a Chinese turn: one way to say it in English. */
  suggest?: string | null;
}

export interface ScenarioProgress {
  checked_through_turn: number;
  /** Goal key → done so far. A goal that is done never goes back. */
  goals: Record<string, boolean>;
  /** Every goal is done and turns are left: offer "end now" or "keep going", once. */
  task_done: boolean;
  /** Set while a check is running: ask again after this. */
  retry_after_ms?: number | null;
}

export interface ScenarioClosing {
  session_id: string;
  status: 'pending' | 'ready';
  end_reason: string;
  /** The role's last line; empty for `user_end` and while pending. */
  closing: ScenarioOpeningSegment[];
  retry_after_ms?: number | null;
}

export type ScenarioGoalLevel = 'met' | 'partial' | 'not_met' | 'unknown';

export interface ScenarioReviewGoal {
  key: string;
  text: string;
  level?: ScenarioGoalLevel | null;
  /** The learner's own line that shows it; null when never touched or unknown. */
  evidence?: string | null;
  /** Why unknown: a code for KaziSpace's use, never shown. */
  reason?: string | null;
}

export interface ScenarioFix {
  said: string;
  better: string;
  why_zh: string;
}

export interface ScenarioExpressionUsed {
  text: string;
  goal: string;
  layer: 'exact' | 'loose';
}

export interface ScenarioReview {
  status: 'pending' | 'ready' | 'failed';
  end_reason?: string | null;
  /** Null while pending, and for a scene whose result is not shown. */
  result?: ScenarioResult | null;
  grade?: ScenarioGrade | null;
  /** Null when the levels are not shown. */
  goals?: ScenarioReviewGoal[] | null;
  fixes: ScenarioFix[];
  expressions: ScenarioExpressionUsed[];
  /** `failed`: the learner's own lines. */
  lines: string[];
  retry_after_ms?: number | null;
}

export type ScenarioEventKind = 'scenario_done_choice' | 'scenario_hint_tap' | 'scenario_expression_tap' | 'scenario_retry';

export interface ScenarioClientEvent {
  client_event_id: string;
  kind: ScenarioEventKind;
  /** `scenario_done_choice` only. */
  choice?: 'end' | 'continue';
}

/** One finished scene in the practice records. Never any words the learner said. */
export interface ScenarioRecord {
  session_id: string;
  card_key: string;
  /** Null when the card no longer exists. */
  title_zh?: string | null;
  title_en?: string | null;
  /** When the scene's result was made (UTC, ISO 8601). */
  at: string;
  end_reason: string;
  turns: number;
  /** Null for a scene whose result is not shown. */
  result?: ScenarioResult | null;
  grade?: ScenarioGrade | null;
  goals_met?: number | null;
  goals_total?: number | null;
  /** True ⇒ `GET …/review` still has the review. */
  review_available: boolean;
}

export interface ScenarioRecords {
  /** Newest first. */
  records: ScenarioRecord[];
  /** Set when older records remain: sent back as `before`. */
  next_before?: string | null;
}
