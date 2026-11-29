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

/** How the learner's last scene on a card came out (`GET scenario/home`, `last_results[card key]`). */
export interface ScenarioLastResult {
  result: ScenarioResult;
  goals_met: number;
  goals_total: number;
  at: string;
}

export interface ScenarioAvailability {
  asr: boolean;
  tts: boolean;
  llm: boolean;
}

export interface ScenarioLimits {
  record_max_ms: number;
  chunk_max_ms: number;
  chunks_max: number;
}

export interface ScenarioHome {
  cards: ScenarioCard[];
  last_results: Record<string, ScenarioLastResult>;
  sessions_left_today: number;
  availability: ScenarioAvailability;
  disclaimer_acked: boolean;
  open_session_id?: string | null;
  limits: ScenarioLimits;
}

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
