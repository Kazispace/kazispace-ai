/** Feedback's six kinds and four statuses, and the copy key of each (messages.md, Kinds and statuses). */
const CATEGORY_KEYS: Record<string, string> = {
  bug: 'bug',
  suggestion: 'suggestion',
  question: 'question',
  experience: 'experience',
  course_ai: 'courseAi',
  other: 'other',
};
const STATUS_KEYS: Record<string, string> = {
  open: 'open',
  in_progress: 'inProgress',
  replied: 'replied',
  closed: 'closed',
};

/** In the order the form lists them. */
export const FEEDBACK_CATEGORIES: readonly string[] = Object.keys(CATEGORY_KEYS);

type Translate = (key: string) => string;

/** The kind's name; a kind this app does not know is shown as Other. */
export function feedbackCategoryName(t: Translate, category: string): string {
  return t(`feedback.category.${CATEGORY_KEYS[category] ?? 'other'}`);
}

/** The status's name; a status this app does not know is shown as its raw value. */
export function feedbackStatusName(t: Translate, status: string): string {
  return STATUS_KEYS[status] ? t(`feedback.status.${STATUS_KEYS[status]}`) : status;
}

export function isKnownFeedbackStatus(status: string): boolean {
  return status in STATUS_KEYS;
}

/**
 * Whether the user can still write in it or close it: Waiting, In progress and Replied. Closed is read-only,
 * and so is a status this app does not know, so that an older app offers nothing the server would refuse.
 */
export function isFeedbackWritable(status: string): boolean {
  return status === 'open' || status === 'in_progress' || status === 'replied';
}
