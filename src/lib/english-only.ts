/**
 * KAZI-1560: KaziSpace is the user's AI partner for learning English. Job search, CVs and mock
 * interviews are no longer offered. These helpers decide what a server-driven surface (chat next
 * actions, next-step cards) must not render: the server may still send the old action types.
 * KAZI-1564 deleted the pages themselves; the middleware sends their old URLs to Exam
 * (`retiredCareerRedirectPath`, using `isRetiredAppPath` below).
 */
import { isSupportedLocale } from '@/lib/constants';
import type { ChatNextAction } from '@/types/chat-envelope';

/** First path segments of the retired (deleted, KAZI-1564) job / CV / interview pages. */
const RETIRED_PATH_SEGMENTS: ReadonlySet<string> = new Set([
  'cv',
  'jobs',
  'job-recommendations',
  'interview',
]);

/**
 * Whether an app path (`/cv/documents`, `/en/jobs/123`, `jobs?x=1`) opens a retired page.
 * A leading locale segment is ignored.
 */
export function isRetiredAppPath(path: string | null | undefined): boolean {
  const raw = (path ?? '').trim();
  if (!raw || /^https?:\/\//i.test(raw)) return false;
  const segments = raw.split(/[?#]/)[0]!.split('/').filter(Boolean);
  const first = segments[0] && isSupportedLocale(segments[0]) ? segments[1] : segments[0];
  return Boolean(first && RETIRED_PATH_SEGMENTS.has(first));
}

/**
 * Chat `next_actions` types that only lead to job search, CVs or mock interviews.
 * `strategy_select` is the CV builder's strategy choice ("Choose a CV strategy").
 */
export const RETIRED_NEXT_ACTION_TYPES: ReadonlySet<string> = new Set([
  'job_search',
  'cv_builder',
  'edit_cv',
  'mock_interview',
  'open_interview',
  'view_job_recommendations',
  'strategy_select',
]);

function hasOwnLabel(action: ChatNextAction): boolean {
  const { label } = action;
  if (!label) return false;
  if (typeof label === 'string') return label.trim().length > 0;
  return Object.values(label).some((value) => Boolean(value?.trim()));
}

export function isRetiredNextAction(action: ChatNextAction): boolean {
  if (RETIRED_NEXT_ACTION_TYPES.has(action.type)) return true;
  if (isRetiredAppPath(action.path)) return true;
  // `open_list` with no path opens the job list, and its fallback label is "View job
  // recommendations": keep it only when the server names both where it goes and what it says.
  if (action.type === 'open_list') return !action.path?.trim() || !hasOwnLabel(action);
  return false;
}

/** The next actions a chat reply may render: everything except job / CV / interview ones. */
export function englishOnlyNextActions(
  actions: ReadonlyArray<ChatNextAction> | null | undefined
): ChatNextAction[] {
  return (actions ?? []).filter((action) => !isRetiredNextAction(action));
}

/**
 * Intent badges for the retired job / CV / interview flows (for example the CV builder's
 * "Resume Mode", e.g. `RESUME_OPTIMIZE`; job search; mock interview). The match is by substring, so a future English
 * intent whose name contains one of these words (say an IELTS speaking "interview") would lose
 * its badge too: give such an intent a name without them, or list the retired intents here
 * explicitly instead (ai #345 R1).
 */
export function isRetiredIntent(intent: string | null | undefined): boolean {
  return /RESUME|(^|_)CV(_|$)|JOB|INTERVIEW|CAREER/i.test(intent ?? '');
}
