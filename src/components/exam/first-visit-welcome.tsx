'use client';

/**
 * KAZI-1841 (kazispace-ui Exam 0.31+ "First visit · Welcome", D90): a signed-in user who has never answered the
 * starting point and has not practised yet (`start_level.ask: true`) is asked two questions, three when the account
 * has no birth year and month, and then starts a free first set of 10 grammar questions in Level Sprint.
 *
 * - Shown once per device and account: Start and Skip are both remembered here; a second device may show it once more
 *   while `ask` is still true (a server-side "seen" flag is not in the first phase).
 * - It covers Exam below the header, the mode switch included (the shell places it); the app's navigation stays usable.
 * - Start saves every answer in ONE `PATCH /api/v1/me`, then opens the first set. Skip saves nothing.
 * - Events (`welcome_shown` …) are not sent: the server offers no request for them yet (Exam "Server support").
 */
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { BirthYearMonthFields } from '@/components/age/birth-year-month-fields';
import { Button } from '@/components/ui/button';
import { useEnglishAbility } from '@/hooks/use-english-ability';
import { setUserInfo } from '@/lib/auth';
import { birthYearMonthPatch, isAcceptableBirthYearMonth } from '@/lib/birth-year-month';
import { loadExamCatalog } from '@/lib/exam-form/api';
import { FORM_TEMPLATE_ID, setName, writeCurrentSet, type CurrentSet } from '@/lib/exam-form/model';
import { savePreferences } from '@/lib/save-preferences';
import { createSpace } from '@/lib/spaces-api';
import { useAuthStore, useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { EnglishStartLevel } from '@/types/english-ability';
import type { User } from '@/types';

const START_LEVEL_LOCKED = 'START_LEVEL_LOCKED';
const LEVELS = ['beginner', 'basic', 'fluent'] as const satisfies readonly EnglishStartLevel[];
/** Question 1 shows this many exams before "More". */
const FIRST_EXAMS = 4;
/** Question 1's last option: no target exam is saved. */
export const UNDECIDED = 'undecided';

export const firstWelcomeSeenKey = (userId: string) => `kazi-first-welcome-seen:${userId}`;

function readSeen(userId: string): boolean {
  try {
    return window.localStorage.getItem(firstWelcomeSeenKey(userId)) === '1';
  } catch {
    return false;
  }
}

function rememberSeen(userId: string): void {
  try {
    window.localStorage.setItem(firstWelcomeSeenKey(userId), '1');
  } catch {
    // Storage blocked: it may show once more on this device, while the server still asks.
  }
}

export function FirstVisitWelcome({
  locale,
  onStarted,
}: {
  locale: string;
  /** Called with the first set once it is created: the shell switches Exam to Level Sprint and opens it. */
  onStarted: (firstSet: CurrentSet) => void;
}) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const user = useAuthStore((s) => s.user);
  if (!isLoggedIn || !user?.id) return null;
  return <SignedInWelcome key={user.id} user={user} locale={locale} onStarted={onStarted} />;
}

function SignedInWelcome({
  user,
  locale,
  onStarted,
}: {
  user: User;
  locale: string;
  onStarted: (firstSet: CurrentSet) => void;
}) {
  const [seen, setSeen] = useState(() => readSeen(user.id));
  const { state } = useEnglishAbility({ enabled: !seen, refreshKey: null });
  const ask = state.kind === 'ready' ? state.ability.start_level?.ask === true : false;
  const open = !seen && ask;

  const setExamWelcomeOpen = useUIStore((s) => s.setExamWelcomeOpen);
  useEffect(() => {
    setExamWelcomeOpen(open);
    return () => setExamWelcomeOpen(false);
  }, [open, setExamWelcomeOpen]);

  if (!open) return null;
  return (
    <WelcomePanel
      user={user}
      locale={locale}
      onClose={() => {
        rememberSeen(user.id);
        setSeen(true);
      }}
      onStarted={onStarted}
    />
  );
}

function WelcomePanel({
  user,
  locale,
  onClose,
  onStarted,
}: {
  user: User;
  locale: string;
  onClose: () => void;
  onStarted: (firstSet: CurrentSet) => void;
}) {
  const t = useTranslations('exam.first.welcome');
  const tLevel = useTranslations('exam.startLevel');
  const tForm = useTranslations('exam.form');
  const tSet = useTranslations('exam.first.set');
  const updateUser = useAuthStore((s) => s.updateUser);
  const queryClient = useQueryClient();
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Asked once when the welcome opens: an answer saved later in this visit does not take Question 3 away.
  const [askAge] = useState(() => user.needsAge === true);
  const [exams, setExams] = useState<string[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [exam, setExam] = useState<string | null>(null);
  const [level, setLevel] = useState<EnglishStartLevel | null>(null);
  const [birth, setBirth] = useState({ year: '', month: '' });
  const [saving, setSaving] = useState(false);
  /** The answers are saved; only creating the set is left (a retry must not save them again). */
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [birthError, setBirthError] = useState<string | null>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    let live = true;
    void loadExamCatalog().then((read) => {
      if (!live) return;
      if (read.kind !== 'list') {
        setExams([]);
        return;
      }
      setExams(read.catalog.exams);
      // A target exam is selected to begin with.
      if (read.catalog.targetExam) setExam((prev) => prev ?? read.catalog.targetExam);
    });
    return () => {
      live = false;
    };
  }, []);

  const birthYear = Number(birth.year);
  const birthMonth = Number(birth.month);
  const birthOk = !askAge || (Boolean(birth.year && birth.month) && isAcceptableBirthYearMonth(birthYear, birthMonth));
  const canStart = !saving && exam !== null && level !== null && birthOk;

  const createFirstSet = async (): Promise<boolean> => {
    const name = setName(tSet('title'), tForm('types.grammar'), locale);
    const created = await createSpace({ template_id: FORM_TEMPLATE_ID, name });
    if (!created.success || !created.data?.id) return false;
    const firstSet: CurrentSet = { spaceId: created.data.id, name, diagnostic: true };
    writeCurrentSet(firstSet);
    onClose();
    onStarted(firstSet);
    return true;
  };

  const start = async () => {
    if (!canStart || level === null) return;
    setSaving(true);
    setFailed(null);
    setBirthError(null);
    if (!saved) {
      const english: { start_level: EnglishStartLevel; target_exam?: string } = { start_level: level };
      if (exam && exam !== UNDECIDED) english.target_exam = exam;
      const also = askAge ? birthYearMonthPatch(birthYear, birthMonth) : {};
      const res = await savePreferences({ english }, user.preferencesUpdatedAt, also);
      if (!res.success || !res.data) {
        setSaving(false);
        if (res.errorCode === START_LEVEL_LOCKED) {
          // The user practised on another device meanwhile: close with no message, Exam shows as usual.
          void queryClient.invalidateQueries({ queryKey: ['english-ability'] });
          onClose();
          return;
        }
        // The server refuses a birth year and month it does not accept (422) with its own message.
        if (askAge && res.status === 422 && res.error) {
          setBirthError(res.error);
          return;
        }
        setFailed(tLevel('failed'));
        return;
      }
      updateUser(res.data);
      setUserInfo({ ...user, ...res.data });
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ['english-ability'] });
    }
    const ok = await createFirstSet();
    setSaving(false);
    if (!ok) setFailed(tForm('startFailed'));
  };

  const shownExams = exams === null ? [] : showAll ? exams : exams.slice(0, FIRST_EXAMS);
  // The target exam stays visible even when it is past the first four.
  const examOptions =
    exam && exam !== UNDECIDED && !shownExams.includes(exam) && exams?.includes(exam)
      ? [...shownExams, exam]
      : shownExams;
  const hasMore = exams !== null && !showAll && exams.length > FIRST_EXAMS;

  const optionClass = (selected: boolean) =>
    cn(
      'min-h-[44px] rounded-lg border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60',
      selected
        ? 'border-primary bg-primary/5 text-workspace-text'
        : 'border-workspace-border bg-white text-workspace-text hover:border-primary hover:bg-primary/5',
    );

  return (
    <div
      className="absolute inset-0 z-30 flex bg-white md:items-center md:justify-center md:bg-black/30 md:p-6"
      data-testid="exam-first-welcome"
    >
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="exam-first-welcome-title"
        aria-busy={saving}
        className="flex min-h-0 w-full flex-col overflow-y-auto bg-white px-4 py-6 md:max-h-full md:max-w-lg md:rounded-2xl md:p-6 md:shadow-xl"
      >
        <h2
          id="exam-first-welcome-title"
          ref={titleRef}
          tabIndex={-1}
          className="text-lg font-semibold text-workspace-text outline-none"
        >
          {t('title')}
        </h2>
        <p className="mt-1 text-sm text-workspace-secondary">{askAge ? t('hintAge') : t('hint')}</p>

        <fieldset className="mt-5" disabled={saving}>
          <legend className="text-sm font-semibold text-workspace-text">{t('examQuestion')}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2" data-testid="exam-first-welcome-exams">
            {examOptions.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={exam === id}
                data-testid={`exam-first-welcome-exam-${id}`}
                onClick={() => setExam(id)}
                className={optionClass(exam === id)}
              >
                <span className="block text-sm font-medium">{tForm(`exams.${id}`)}</span>
              </button>
            ))}
            {hasMore ? (
              <button
                type="button"
                data-testid="exam-first-welcome-more"
                onClick={() => setShowAll(true)}
                className="min-h-[44px] rounded-lg px-3 py-2 text-left text-sm text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {t('more')}
              </button>
            ) : null}
            <button
              type="button"
              aria-pressed={exam === UNDECIDED}
              data-testid="exam-first-welcome-exam-undecided"
              onClick={() => setExam(UNDECIDED)}
              className={cn(optionClass(exam === UNDECIDED), 'col-span-2')}
            >
              <span className="block text-sm font-medium">{t('undecided')}</span>
            </button>
          </div>
        </fieldset>

        <fieldset className="mt-5" disabled={saving}>
          <legend className="text-sm font-semibold text-workspace-text">{tLevel('title')}</legend>
          <div className="mt-2 grid gap-2">
            {LEVELS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={level === value}
                data-testid={`exam-first-welcome-level-${value}`}
                onClick={() => setLevel(value)}
                className={optionClass(level === value)}
              >
                <span className="block text-sm font-semibold">{tLevel(value)}</span>
                <span className="mt-0.5 block text-xs text-workspace-secondary">{tLevel(`${value}Hint`)}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {askAge ? (
          <fieldset className="mt-5" disabled={saving} data-testid="exam-first-welcome-age">
            <legend className="text-sm font-semibold text-workspace-text">{t('ageQuestion')}</legend>
            <div className="mt-2">
              <BirthYearMonthFields
                idPrefix="exam-first-welcome-birth"
                year={birth.year}
                month={birth.month}
                disabled={saving}
                onChange={(next) => {
                  setBirth(next);
                  setBirthError(null);
                }}
              />
            </div>
            <p className="mt-2 text-xs text-workspace-secondary">{t('ageHint')}</p>
            {birthError ? (
              <p role="alert" className="mt-1 text-xs text-red-600" data-testid="exam-first-welcome-birth-error">
                {birthError}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        <div className="mt-6">
          <Button
            type="button"
            className="w-full"
            disabled={!canStart}
            onClick={() => void start()}
            data-testid="exam-first-welcome-start"
          >
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            {t('start')}
          </Button>
          <p className="mt-1 text-center text-xs text-workspace-secondary">{t('startHint')}</p>
          {failed ? (
            <p role="alert" className="mt-2 text-center text-sm text-red-600" data-testid="exam-first-welcome-failed">
              {failed}
            </p>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            data-testid="exam-first-welcome-skip"
            className="mx-auto mt-3 block min-h-[44px] rounded-lg px-3 text-sm text-workspace-secondary hover:bg-workspace-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
          >
            {t('skip')}
          </button>
        </div>
      </section>
    </div>
  );
}
