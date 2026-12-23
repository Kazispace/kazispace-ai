/**
 * Checking answers (KAZI-1737; kazispace-ui easy-listening.md, "Answering"): the attempt id, the resend
 * rules and how the result is shown.
 */
import type { ApiResponse } from '@/types';
import {
  FL_CODE_ANSWERS_INCOMPLETE,
  FL_CODE_ATTEMPT_ID_CONFLICT,
  FL_CODE_ATTEMPT_IN_PROGRESS,
  FL_CODE_ITEM_NOT_FOUND,
} from '@/lib/fun-listening/api';
import type { FunListeningAttemptResult } from '@/types/fun-listening';

/** A new attempt id, made on the device when the user presses Check answers. */
export function newAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `fl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** `409 fl_attempt_in_progress`: send again with the same id every 1.5 seconds, at most 10 times. */
export const IN_PROGRESS_RETRY_MS = 1500;
export const IN_PROGRESS_RETRIES = 10;
/** `attempt_pending`: the page asks again after 30 seconds. */
export const PENDING_RECHECK_MS = 30_000;

export type CheckOutcome =
  | { kind: 'result'; result: FunListeningAttemptResult }
  /** Still being finished after the last resend: `listening.feedback.gaveUp`. */
  | { kind: 'gaveUp' }
  /** `422 fl_answers_incomplete`: the answers stay and the button is enabled again. */
  | { kind: 'incomplete' }
  /** `409 fl_item_not_found`: the practice is gone. */
  | { kind: 'gone' }
  /** Anything else (network included): the answers stay; a resend uses the same id. */
  | { kind: 'failed'; attemptId: string };

/**
 * Sends one check. `send(id)` posts the answers with that id. In progress: resend with the same id; an id
 * conflict: one new id, once (an app fault, logged). A failure keeps the id so a resend never charges twice.
 */
export async function checkAnswers(
  attemptId: string,
  send: (attemptId: string) => Promise<ApiResponse<FunListeningAttemptResult>>,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<CheckOutcome> {
  let id = attemptId;
  let conflictRetried = false;
  let inProgress = 0;
  for (;;) {
    const res = await send(id);
    if (res.success && res.data) return { kind: 'result', result: res.data };
    if (res.errorCode === FL_CODE_ATTEMPT_IN_PROGRESS) {
      if (inProgress >= IN_PROGRESS_RETRIES) return { kind: 'gaveUp' };
      inProgress += 1;
      await wait(IN_PROGRESS_RETRY_MS);
      continue;
    }
    if (res.errorCode === FL_CODE_ATTEMPT_ID_CONFLICT && !conflictRetried) {
      console.error('[fun-listening] attempt id conflict; sending once more with a new id');
      conflictRetried = true;
      id = newAttemptId();
      continue;
    }
    if (res.errorCode === FL_CODE_ANSWERS_INCOMPLETE) return { kind: 'incomplete' };
    if (res.errorCode === FL_CODE_ITEM_NOT_FOUND) return { kind: 'gone' };
    return { kind: 'failed', attemptId: id };
  }
}

/** `charge.remaining` with trailing zeros and a trailing point removed, at most two decimals: "12.50" → "12.5". */
export function formatRemaining(remaining: string): string {
  const n = Number(remaining);
  if (!Number.isFinite(n)) return remaining;
  return String(Math.round(n * 100) / 100);
}

/** The first-time credit note shows once per device. */
export const FIRST_CHARGE_NOTE_KEY = 'kazi.listening.firstChargeSeen';

export function firstChargeNoteSeen(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(FIRST_CHARGE_NOTE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markFirstChargeNoteSeen(): void {
  try {
    window.localStorage.setItem(FIRST_CHARGE_NOTE_KEY, '1');
  } catch {
    /* private mode: the note may show again */
  }
}
