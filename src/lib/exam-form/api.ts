/** KAZI-1493: the reads Form mode needs, on existing endpoints only (no form endpoint, D42). */
import { apiRequest } from '@/lib/api-client';
import { createSpace, normalizeSpaceSummary } from '@/lib/spaces-api';
import type { SpaceSummary } from '@/types/spaces';

import {
  FORM_TEMPLATE_ID,
  againSet,
  parseFormPoints,
  parseFormResult,
  parseServedProblemTypes,
  writeCurrentSet,
  type CurrentSet,
  type FormPoint,
  type FormPoints,
  type FormResult,
  type ServedProblemTypes,
} from './model';

/** What the Form home page reads from `GET /api/v1/me`. */
export interface ExamCatalog {
  /** `english_exams` (D44): the user's own ordered exam list, already limited to exams the server can serve. */
  exams: string[];
  /** `english_exam_problem_types` (KAZI-1510); `null` when missing (an older server): use the fallback table. */
  types: ServedProblemTypes | null;
  /** KAZI-1841: `preferences.english.target_exam` when it is one of `exams`, else `null`. */
  targetExam: string | null;
}

function targetExamOf(data: Record<string, unknown>, exams: string[]): string | null {
  const prefs = data.preferences as { english?: { target_exam?: unknown } } | null | undefined;
  const raw = prefs && typeof prefs === 'object' ? prefs.english?.target_exam : undefined;
  return typeof raw === 'string' && exams.includes(raw) ? raw : null;
}

/**
 * One read of the exam list (KAZIOP-53): a failed read is not the same as "no list".
 * - `list`: the read worked and the server sent `english_exams`.
 * - `none`: the read worked but `english_exams` is missing (an older server): the "no exam list" state.
 * - `failed`: the read failed (an HTTP error, a network error or a time-out). `transportRetried` is true when
 *   the transport already called fetch() twice (`retried`, see `apiRequest`); a body that failed after one
 *   fetch() was tried once, so it is false. `status` is the HTTP status, when there was one.
 */
export type ExamCatalogRead =
  | { kind: 'list'; catalog: ExamCatalog }
  | { kind: 'none' }
  | { kind: 'failed'; transportRetried: boolean; status?: number };

/** `GET /api/v1/me` → the exam list and each exam's problem types, once, with no retry of its own. */
export async function readExamCatalog(): Promise<ExamCatalogRead> {
  const res = await apiRequest<Record<string, unknown>>('/api/v1/me');
  if (!res.success || !res.data) {
    return { kind: 'failed', transportRetried: res.retried === true, status: res.status };
  }
  const raw = res.data.english_exams;
  if (!Array.isArray(raw)) return { kind: 'none' };
  const exams = raw.filter((e): e is string => typeof e === 'string' && e.length > 0);
  return {
    kind: 'list',
    catalog: {
      exams,
      types: parseServedProblemTypes(res.data.english_exam_problem_types),
      targetExam: targetExamOf(res.data, exams),
    },
  };
}

/** The pause before the Form home page's one retry (the same pause the transport uses between read attempts). */
export const CATALOG_RETRY_DELAY_MS = 1_000;

/**
 * The Form home page's read (KAZIOP-53, kazispace-ui Exam "States"): a failed read is tried once more on its own
 * before the page shows its load error. A network error or time-out the transport already tried twice counts as
 * the one retry (a body that failed after one fetch() does not); an expired session (401) is not retried (the app signs the user out).
 */
export async function loadExamCatalog({
  retryDelayMs = CATALOG_RETRY_DELAY_MS,
}: { retryDelayMs?: number } = {}): Promise<ExamCatalogRead> {
  const first = await readExamCatalog();
  if (first.kind !== 'failed' || first.transportRetried || first.status === 401) return first;
  if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  return readExamCatalog();
}

/**
 * `GET /api/v1/me` → the exam list and each exam's problem types, or `null` when there is none to use (an older
 * server, or the read failed). For callers that only need "has the user an exam" and treat both alike; the Form
 * home page uses `loadExamCatalog`, which tells them apart.
 */
export async function getExamCatalog(): Promise<ExamCatalog | null> {
  const read = await readExamCatalog();
  return read.kind === 'list' ? read.catalog : null;
}

/** A Form mode set as listed: its summary and its result (`form_result`; `null` = not marked, or an older server). */
export interface FormSetSummary extends SpaceSummary {
  form_result: FormResult | null;
  /** KAZI-1841: the set's good and weak point (both `null` when not given). */
  form_points: FormPoints;
}

/** Past and current sets: `GET /api/v1/spaces?include_form=true`, `exam_form` only, newest first. */
export async function listFormSets(): Promise<FormSetSummary[] | null> {
  const res = await apiRequest<{ spaces?: Record<string, unknown>[] }>('/api/v1/spaces?include_form=true');
  if (!res.success || !res.data) return null;
  return (res.data.spaces ?? [])
    .map((raw) => ({
      ...normalizeSpaceSummary(raw),
      form_result: parseFormResult(raw.form_result),
      form_points: parseFormPoints(raw.form_result),
    }))
    .filter((s) => s.template_id === FORM_TEMPLATE_ID && s.status !== 'deleted')
    .sort((a, b) => (b.last_active_at ?? '').localeCompare(a.last_active_at ?? ''));
}

/**
 * KAZI-1908 (Exam 0.34, New set): start another set the way `current` was started — a new `exam_form` space,
 * recorded as the set in progress; the Practice screen then sends its one first turn (one charge, D45).
 * `null` when there is nothing to repeat (`againSet`) or the space could not be created.
 */
export async function createAgainSet(current: CurrentSet, name: string): Promise<CurrentSet | null> {
  const again = againSet(current);
  if (!again) return null;
  const created = await createSpace({ template_id: FORM_TEMPLATE_ID, name });
  if (!created.success || !created.data?.id) return null;
  const next: CurrentSet = { spaceId: created.data.id, name, ...again };
  writeCurrentSet(next);
  return next;
}

/**
 * KAZI-1841: start a set on one weak point (the result card's Practise this, and Today's practice). Creates the
 * `exam_form` space and records it as the set in progress; the Practice screen then sends `focusTurn`. `null` when
 * the point has no `start` or the space could not be created.
 */
export async function createFocusSet(weak: FormPoint, name: string): Promise<CurrentSet | null> {
  if (!weak.start) return null;
  const created = await createSpace({ template_id: FORM_TEMPLATE_ID, name });
  if (!created.success || !created.data?.id) return null;
  const next: CurrentSet = {
    spaceId: created.data.id,
    name,
    exam: weak.start.exam_type,
    focus: { exam: weak.start.exam_type, tag: weak.tag, message: weak.start.message },
  };
  writeCurrentSet(next);
  return next;
}
