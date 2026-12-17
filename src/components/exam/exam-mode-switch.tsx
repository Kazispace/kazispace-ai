'use client';

import { useRef, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';

import { EXAM_MODES, type ExamMode } from '@/lib/exam-mode';
import { cn } from '@/lib/utils';

/**
 * Exam's mode switch (kazispace-ui Exam 0.1.1, "Modes" and "Accessibility"; D36): Chat, Level Sprint and,
 * since Exam 0.17 (D67, KAZI-1695), Ability passport. Unlike the tab bar, this really is a set of tabs on one screen: a tab list of three tabs,
 * each controlling the panel below, arrow keys moving between them. The only row of tabs
 * inside a destination; it stays under the header while the content scrolls.
 *
 * KAZI-1535 (kazispace-ui Exam 0.11, D51): the switch row takes Radio's dark blue-purple look
 * (`radio.*` tokens, D48); the rest of the Exam page keeps the app's usual light look.
 */
export function ExamModeSwitch({
  mode,
  onChange,
  panelId,
}: {
  mode: ExamMode;
  onChange: (mode: ExamMode) => void;
  panelId: (mode: ExamMode) => string;
}) {
  const t = useTranslations('exam');
  const refs = useRef<Record<ExamMode, HTMLButtonElement | null>>({ chat: null, form: null, passport: null });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    // Three tabs since Exam 0.17: the arrow's direction matters (in RTL the row is mirrored, so is the arrow).
    const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
    const next = EXAM_MODES[(EXAM_MODES.indexOf(mode) + step + EXAM_MODES.length) % EXAM_MODES.length];
    onChange(next);
    refs.current[next]?.focus();
  };

  return (
    <div
      data-testid="exam-mode-switch-row"
      className="shrink-0 bg-gradient-to-r from-radio-bg-top to-radio-bg-bottom px-4 py-2 rtl:bg-gradient-to-l"
    >
      <div
        role="tablist"
        aria-label={t('modes')}
        onKeyDown={onKeyDown}
        data-testid="exam-mode-switch"
        className="mx-auto flex w-full max-w-md rounded-full bg-radio-surface p-1 md:mx-0"
      >
        {EXAM_MODES.map((m) => {
          const selected = m === mode;
          return (
            <button
              key={m}
              ref={(el) => {
                refs.current[m] = el;
              }}
              type="button"
              role="tab"
              id={`exam-mode-tab-${m}`}
              aria-selected={selected}
              aria-controls={panelId(m)}
              tabIndex={selected ? 0 : -1}
              data-testid={`exam-mode-${m}`}
              onClick={() => onChange(m)}
              className={cn(
                // At least 44px tall (size.touch-target); the selected one is filled and bolder.
                // Selected: Radio's accent gradient with white text; the other: Radio's secondary text.
                'min-h-11 flex-1 rounded-full px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-radio-ring',
                selected
                  ? 'bg-gradient-to-r from-radio-accent-start to-radio-accent-end font-semibold text-radio-on-accent shadow-sm'
                  : 'font-medium text-radio-secondary hover:text-radio-text'
              )}
            >
              {t(`mode.${m}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
