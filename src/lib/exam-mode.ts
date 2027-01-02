/**
 * Exam's modes (kazispace-ui Exam 0.1.1, D36; KAZI-1485): Chat is the English Space's
 * conversation, Form (「等级速炼」 / Level Sprint, D66) picks questions on a page, and since Exam 0.17
 * (D67, KAZI-1695) Passport (「能力护照」) shows the English passport, moved here from Studio.
 * Chat the first time; after that, the mode the user used last. Remembered per browser only:
 * a lost or unknown value just means Chat again.
 */
export type ExamMode = 'chat' | 'form' | 'passport';

export const EXAM_MODES: readonly ExamMode[] = ['chat', 'form', 'passport'] as const;

const isExamMode = (v: unknown): v is ExamMode => typeof v === 'string' && (EXAM_MODES as readonly string[]).includes(v);
export const EXAM_MODE_STORAGE_KEY = 'kazi.exam.mode';

export function readExamMode(): ExamMode {
  if (typeof window === 'undefined') return 'chat';
  try {
    const stored = window.localStorage.getItem(EXAM_MODE_STORAGE_KEY);
    return isExamMode(stored) ? stored : 'chat';
  } catch {
    return 'chat';
  }
}

/**
 * Fired on `window` by {@link writeExamMode} (KAZI-1800). The shell that shows Exam stays mounted across client
 * navigation, so a link elsewhere that sets the mode and then opens Exam (「我的记忆」, "See your level") must tell the
 * switch already on screen; reading storage once on mount is not enough.
 */
export const EXAM_MODE_EVENT = 'kazi:exam-mode';

export function writeExamMode(mode: ExamMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXAM_MODE_STORAGE_KEY, mode);
  } catch {
    /* storage unavailable: the mode is not remembered, but the switch on screen still follows it */
  }
  window.dispatchEvent(new CustomEvent<ExamMode>(EXAM_MODE_EVENT, { detail: mode }));
}
