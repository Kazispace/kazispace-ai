/**
 * Easy Listening (KAZI-1737; kazispace-ui easy-listening.md, Data). Written from the client contract,
 * kazispace-ui `interfaces/openapi/client-api.json`, the `FunListening*` schemas under
 * `/api/v1/fun-listening`; the contract governs, these types follow it.
 */

export type FunListeningBand = 'A2' | 'B1' | 'B2' | 'C1';

export const FUN_LISTENING_BANDS: readonly FunListeningBand[] = ['A2', 'B1', 'B2', 'C1'] as const;

/** The three practice kinds; `daily_quote` is Quote of the day, which is not a practice. */
export type FunListeningPracticeKind = 'scene_dialogue' | 'life_explainer' | 'dictation';
export type FunListeningKind = FunListeningPracticeKind | 'daily_quote';

/** `GET home`: once when Listening opens. */
export interface FunListeningHome {
  default_band: FunListeningBand;
  band_source: string;
  aigc_label: boolean;
  /** 14 to 17, in rest hours or with today's time used up: `night` or `daily_cap`; otherwise null. */
  age_gate?: string | null;
  age_gate_message?: string | null;
}

export interface FunListeningItemCard {
  item_id: string;
  kind: FunListeningKind;
  title_zh?: string | null;
  title_en?: string | null;
  band_served: string;
  release_date: string;
  duration_ms: number;
  ai_generated: boolean;
  done?: boolean | null;
  /** The user has played it at least once (backend: any listen event). Absent from an older server. */
  listened?: boolean | null;
}

export interface FunListeningSection {
  kind: FunListeningPracticeKind;
  items: FunListeningItemCard[];
}

export interface FunListeningQuote {
  en?: string | null;
  zh?: string | null;
}

export interface FunListeningAttribution {
  author?: string | null;
  work?: string | null;
  locator?: string | null;
  form?: string | null;
  [key: string]: unknown;
}

export interface FunListeningDailyQuote {
  item_id: string;
  release_date: string;
  level?: string | null;
  quote: FunListeningQuote;
  attribution: FunListeningAttribution;
  /** The user has played it at least once (contract 2.19.0). */
  listened?: boolean | null;
}

/** `GET recommended`: For you. */
export interface FunListeningRecommended {
  band: FunListeningBand;
  sections: FunListeningSection[];
  daily_quotes: FunListeningDailyQuote[];
}

/** `GET items`: All, newest first, pages of 20. */
export interface FunListeningItems {
  items: FunListeningItemCard[];
  next_cursor?: string | null;
}

export interface FunListeningSubtitle {
  index: number;
  start_ms: number;
  end_ms: number;
  en: string;
  zh?: string | null;
}

export interface FunListeningVocab {
  term?: string | null;
  gloss_zh?: string | null;
  cue?: number | null;
  vocab_id?: number | null;
}

export interface FunListeningQuestion {
  qid?: string | null;
  type: string;
  stem_en?: string | null;
  options: string[];
}

export interface FunListeningBlank {
  blank: number;
  cue?: number | null;
  start?: number | null;
  end?: number | null;
  /** The answer's first letter, shown while typing (contract 2.19.0). */
  hint?: string | null;
}

/** `POST items/{item_id}/dictation/check`: one blank right or not; free, never the answer. */
export interface FunListeningBlankCheck {
  blank: number;
  correct: boolean;
}

export interface FunListeningScore {
  correct?: number | null;
  total?: number | null;
}

export type FunListeningFeedbackStatus = 'ok' | 'off' | 'fallback' | 'insufficient';

export interface FunListeningFeedbackPoint {
  tag?: string | null;
  cue?: number | null;
  note_zh?: string | null;
}

export interface FunListeningFeedback {
  status: FunListeningFeedbackStatus;
  text_zh?: string | null;
  points: FunListeningFeedbackPoint[];
  ai_generated?: boolean;
}

export type FunListeningChargeStatus = 'consumed' | 'free' | 'refunded' | 'insufficient' | 'uncharged';

export interface FunListeningCharge {
  status: FunListeningChargeStatus;
  /** A string such as "12.00". */
  remaining: string;
}

export interface FunListeningAttemptResult {
  attempt_id: string;
  band_served?: string | null;
  score: FunListeningScore;
  results: Record<string, unknown>[];
  feedback: FunListeningFeedback;
  charge: FunListeningCharge;
}

/** `GET items/{item_id}`: a practice, a dictation or a quote. */
export interface FunListeningItemDetail extends FunListeningItemCard {
  audio_url?: string | null;
  subtitles: FunListeningSubtitle[];
  vocab: FunListeningVocab[];
  questions: FunListeningQuestion[];
  blanks: FunListeningBlank[];
  /** Dictation: every answer plus 2-3 other words, in the order to show; null for an older recorded dictation. */
  bank?: string[] | null;
  provenance?: Record<string, unknown> | null;
  quote?: FunListeningQuote | null;
  attribution?: FunListeningAttribution | null;
  last_attempt?: FunListeningAttemptResult | null;
  attempt_pending?: boolean;
}

export interface FunListeningChoice {
  qid: string;
  choice: number;
}

export interface FunListeningBlankAnswer {
  blank: number;
  text: string;
}

export type FunListeningEventKind = 'play' | 'progress' | 'finished' | 'replay' | 'speed_changed';

export interface FunListeningEvent {
  item_id: string;
  band?: string | null;
  kind: FunListeningEventKind;
  position_ms?: number | null;
  speed?: number | null;
}

export interface FunListeningHistoryRow {
  attempt_id: string;
  item_id: string;
  kind?: FunListeningKind | null;
  title_zh?: string | null;
  title_en?: string | null;
  band: string;
  score: FunListeningScore;
  feedback_status?: string | null;
  /** UTC, ending in `Z`. */
  created_at: string;
  withdrawn: boolean;
}

export interface FunListeningHistory {
  items: FunListeningHistoryRow[];
  next_cursor?: string | null;
}

export interface FunListeningStats {
  listen_minutes: number;
  streak_days: number;
  finished: number;
  question_accuracy?: number | null;
  questions_total: number;
  dictation_accuracy?: number | null;
  blanks_total: number;
  vocab_count: number;
}

export interface FunListeningVocabRow {
  vocab_id: number;
  term: string;
  gloss_zh: string;
  item_id: string;
  created_at: string;
}

export interface FunListeningVocabList {
  items: FunListeningVocabRow[];
  next_cursor?: string | null;
}
