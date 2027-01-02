/**
 * KAZI-1069 — `GET /api/v1/english/ability` response (ET Capability §5.5.6).
 *
 * Shape mirrors backend `agents/english_tutor/ability.compute_ability`; the test fixture
 * `lib/english-tutor/__fixtures__/kazi1067_ability_response.json` is generated from it.
 * All scores are on the 0–6 continuous scale, already rounded to two decimals.
 */
import type { ChatNextAction } from '@/types/chat-envelope';

export type EnglishAbilityTrend = 'improving' | 'stable' | 'declining';

export interface EnglishAbilityWindow {
  n: number;
  /** Earlier-half mean (v1.0.21) — not the first score. */
  from: number;
  /** Later-half mean (v1.0.21) — not the latest score; use `points` for that. */
  to: number;
  /** `to − from`; may be negative. */
  delta: number;
}

export interface EnglishAbilityDimension {
  id: string;
  label: string;
  score: number | null;
}

export interface EnglishAbilityPoint {
  at: string | null;
  score: number | null;
  exam_type?: string | null;
}

export interface EnglishAbilityModality {
  current: number | null;
  trend: EnglishAbilityTrend | null;
  window: EnglishAbilityWindow;
  dimensions: EnglishAbilityDimension[];
  points: EnglishAbilityPoint[];
}

export type EnglishAbilityModalityId = 'writing' | 'speaking';

/**
 * KAZI-1083 — one of the weakest three (Capability §5.5.6 v1.0.24). Ranked by the same
 * backend function as the chat's "practise next" suggestion, so `weak_tags[0]` is that tag.
 */
export interface EnglishAbilityWeakTag {
  tag: string;
  skill_area: string;
  /** 0–1 mastery probability, two decimals. */
  p_mastery: number;
  /** Evidence count (≥ 3). */
  obs_count: number;
  label: { zh: string; en: string };
  /** The graded turn's `et_next_practice` button — sent through the same chat path. */
  action: ChatNextAction;
}

export interface EnglishAbility {
  scale: string;
  scale_version: string;
  overall: number | null;
  modalities: Partial<Record<EnglishAbilityModalityId, EnglishAbilityModality | null>>;
  resolved_tags: string[];
  /** `null` = not given (switch off / read failed / incomplete); `[]` = no tag has 3 attempts yet. */
  weak_tags?: EnglishAbilityWeakTag[] | null;
  updated_at: string | null;
  /**
   * KAZI-1748 / KAZI-1751 (kazispace-ui Exam 0.19 / 0.21, Passport mode "Ability"). All three are `null` when the
   * server has the switch off, could not read them, or predates them (older servers omit them).
   */
  objective?: EnglishPassportObjective | null;
  /** The passport overall: writing and speaking currents plus `high`-confidence grammar and vocabulary. */
  passport_overall?: number | null;
  /**
   * KAZI-1778: the A1 to C2 level of each score the passport shows, with the server's 0.10 margin at a boundary.
   * `null` / missing: switched off, not read, or an older server.
   */
  passport_levels?: Partial<Record<'overall' | EnglishPassportSkill, string | null>> | null;
  passport_trend?: EnglishPassportTrend | null;
  /** KAZI-1779 (Exam 0.26): practice towards each score, whole questions; `null` / missing as above. */
  objective_progress?: Partial<Record<EnglishPassportObjectiveSkill, EnglishPassportProgress | null>> | null;
  /** KAZI-1779 (Exam 0.26 "Starting point"): `ask` = never answered and no practice yet. */
  start_level?: { value: EnglishStartLevel | null; ask: boolean } | null;
  /**
   * KAZI-1841 (Exam "Result card"): the passport's grammar level in the published terms of the user's target exam;
   * `grammar` is a range such as "5.5–6.5", or `null` when that level has no published mapping. `null` / missing:
   * no target exam, no published scale for it, or an older server.
   */
  passport_exam_terms?: { exam: string; scale: string; grammar: string | null } | null;
  /** KAZI-1841: days (UTC+6) with a marked practice; `null` / missing when it cannot be read or an older server. */
  practice_days?: number | null;
}

export type EnglishStartLevel = 'beginner' | 'basic' | 'fluent' | 'skip';

export interface EnglishPassportProgress {
  done: number;
  needed: number;
}

export type EnglishPassportObjectiveSkill = 'grammar' | 'vocabulary';
export type EnglishPassportSkill = 'writing' | 'speaking' | EnglishPassportObjectiveSkill;

/** One grammar or vocabulary cell; `null` = not enough practice yet (10 weighted questions). */
export interface EnglishPassportObjectiveCell {
  score: number;
  confidence: 'high' | 'medium';
  /** Answer units — ⛔ never shown (the thresholds count weight). */
  evidence_n: number;
  /** Weighted question count, two decimals; the count shown is its floor (capped at 29 with `medium`). */
  evidence_weight: number;
}

export type EnglishPassportObjective = Partial<
  Record<EnglishPassportObjectiveSkill, EnglishPassportObjectiveCell | null>
>;

export interface EnglishPassportTrendPoint {
  /** `YYYY-MM-DD` in the user's time zone. */
  date: string;
  overall: number | null;
  /** Since 0.21 (KAZI-1751); absent from servers before that release. */
  skills?: Partial<Record<EnglishPassportSkill, number | null>> | null;
}

/** The server's own change; clients show it, ⛔ never recompute it from the points. */
export interface EnglishPassportChange {
  from_date: string;
  from: number;
  to: number;
  delta: number;
}

export interface EnglishPassportTrend {
  days: number;
  zone: string;
  /** 15 days, oldest first, today last. */
  points: EnglishPassportTrendPoint[];
  /** Since 0.21 (KAZI-1751); absent from servers before that release. */
  change?: Partial<Record<'overall' | EnglishPassportSkill, EnglishPassportChange | null>> | null;
}
