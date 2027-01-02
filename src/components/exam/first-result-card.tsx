'use client';

/**
 * KAZI-1841 (kazispace-ui Exam 0.33 "First visit · Result card", D90): when the first set is marked, one card above the
 * tutor's marking card. Rows in the spec's order; a row whose data is missing is left out.
 *
 * - The level is the passport's own (`passport_levels.grammar`), read again after the set is marked. No grammar level
 *   yet ⇒ neither Level nor "In your exam's terms" shows, and the card says nothing about a level.
 * - "In your exam's terms" is the server's `passport_exam_terms.grammar`. With no target exam the exam question shows
 *   there instead; an answer saves the target exam and, once the ability is read again, shows the row.
 * - What went well / Work on next / Tomorrow come from the set's `form_result` (`good_point`, `weak_point`).
 * - Practise this starts a set on the weak point (charged as usual); it is not shown when `weak_point.start` is `null`.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { useEnglishAbility } from '@/hooks/use-english-ability';
import { setUserInfo } from '@/lib/auth';
import { listFormSets, loadExamCatalog } from '@/lib/exam-form/api';
import { pointName, scoreTone, type FormPoint, type FormPoints, type FormResult } from '@/lib/exam-form/model';
import { savePreferences } from '@/lib/save-preferences';
import { useAuthStore } from '@/lib/store';
import { cn } from '@/lib/utils';

interface SetRead {
  result: FormResult | null;
  points: FormPoints;
}

export function FirstResultCard({
  spaceId,
  locale,
  onPractise,
  onPassport,
}: {
  spaceId: string;
  locale: string;
  /** Start a set on the weak point; resolves `false` when it could not be started. */
  onPractise: (weak: FormPoint) => Promise<boolean>;
  onPassport?: () => void;
}) {
  const t = useTranslations('exam.first.result');
  const tWelcome = useTranslations('exam.first.welcome');
  const tForm = useTranslations('exam.form');
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const queryClient = useQueryClient();

  const [set, setSet] = useState<SetRead | null | undefined>(undefined);
  // Its own key, read on mount: the passport level after this set, never a reading cached before it was marked.
  const { state } = useEnglishAbility({
    enabled: true,
    refreshKey: `first-result:${spaceId}`,
    refetchOnMount: 'always',
  });
  const ability = state.kind === 'ready' ? state.ability : null;

  useEffect(() => {
    let live = true;
    void listFormSets().then((sets) => {
      if (!live) return;
      const mine = sets?.find((s) => s.id === spaceId);
      setSet(mine ? { result: mine.form_result, points: mine.form_points } : null);
    });
    return () => {
      live = false;
    };
  }, [spaceId]);

  const level = ability?.passport_levels?.grammar ?? null;
  const terms = ability?.passport_exam_terms ?? null;

  // With no target exam, the exam question shows where the exam's terms would.
  const [exams, setExams] = useState<string[] | null>(null);
  const [hasTarget, setHasTarget] = useState<boolean | null>(null);
  const needExamQuestion = Boolean(level) && !terms;
  useEffect(() => {
    if (!needExamQuestion || exams !== null) return;
    let live = true;
    void loadExamCatalog().then((read) => {
      if (!live) return;
      setExams(read.kind === 'list' ? read.catalog.exams : []);
      setHasTarget(read.kind === 'list' ? read.catalog.targetExam !== null : null);
    });
    return () => {
      live = false;
    };
  }, [needExamQuestion, exams]);

  const [savingExam, setSavingExam] = useState(false);
  const [examFailed, setExamFailed] = useState(false);
  const chooseExam = async (exam: string) => {
    if (savingExam || !user) return;
    setSavingExam(true);
    setExamFailed(false);
    const res = await savePreferences({ english: { target_exam: exam } }, user.preferencesUpdatedAt);
    setSavingExam(false);
    if (!res.success || !res.data) {
      setExamFailed(true);
      return;
    }
    updateUser(res.data);
    setUserInfo({ ...user, ...res.data });
    setHasTarget(true);
    // Reads the ability again (this card's key included): the exam's terms row then shows.
    void queryClient.invalidateQueries({ queryKey: ['english-ability'] });
  };

  const [starting, setStarting] = useState(false);
  const practise = async (weak: FormPoint) => {
    if (starting) return;
    setStarting(true);
    const ok = await onPractise(weak);
    if (!ok) setStarting(false);
  };

  if (set === undefined) return null;
  const result = set?.result ?? null;
  const good = set?.points.good ?? null;
  const weak = set?.points.weak ?? null;
  const days = ability?.practice_days;
  const tone = scoreTone(result);

  return (
    <section
      className="rounded-xl border border-primary/30 bg-white p-4 shadow-sm"
      aria-labelledby="exam-first-result-title"
      data-testid="exam-first-result"
    >
      <h3 id="exam-first-result-title" className="text-base font-semibold text-workspace-text">
        {t('title')}
      </h3>

      {result && result.kind === 'score' ? (
        <p className="mt-2 text-3xl font-semibold tabular-nums text-workspace-text" data-testid="exam-first-result-score">
          <span
            data-tone={tone ?? undefined}
            className={cn(tone === 'good' ? 'text-exam-score-good' : tone === 'low' ? 'text-exam-score-low' : '')}
          >
            {result.correct}
          </span>
          {` / ${result.total}`}
        </p>
      ) : null}

      {level ? (
        <div className="mt-3" data-testid="exam-first-result-level">
          <p className="text-sm font-medium text-workspace-text">{t('level', { level })}</p>
          <p className="mt-0.5 text-xs text-workspace-secondary">{t('estimate')}</p>
        </div>
      ) : null}

      {level && terms?.grammar ? (
        <p className="mt-2 text-sm text-workspace-text" data-testid="exam-first-result-exam-level">
          {t('examLevel', { exam: tForm(`exams.${terms.exam}`), range: terms.grammar })}
        </p>
      ) : null}

      {level && !terms && hasTarget === false && exams && exams.length > 0 ? (
        <fieldset className="mt-3" disabled={savingExam} data-testid="exam-first-result-exam-question">
          <legend className="text-sm font-medium text-workspace-text">{tWelcome('examQuestion')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {exams.map((id) => (
              <button
                key={id}
                type="button"
                data-testid={`exam-first-result-exam-${id}`}
                onClick={() => void chooseExam(id)}
                className="min-h-[44px] rounded-lg border border-workspace-border px-3 text-sm text-workspace-text hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
              >
                {tForm(`exams.${id}`)}
              </button>
            ))}
          </div>
          {examFailed ? (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {tForm('startFailed')}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {good ? (
        <div className="mt-3" data-testid="exam-first-result-good">
          <p className="text-xs text-workspace-secondary">{t('goodPoint')}</p>
          <p className="text-sm text-workspace-text">{pointName(good, locale)}</p>
        </div>
      ) : null}

      {weak ? (
        <div className="mt-3" data-testid="exam-first-result-weak">
          <p className="text-xs text-workspace-secondary">{t('weakPoint')}</p>
          <p className="text-sm text-workspace-text">{pointName(weak, locale)}</p>
        </div>
      ) : null}

      {typeof days === 'number' && days > 0 ? (
        <p className="mt-3 text-xs text-workspace-secondary" data-testid="exam-first-result-saved">
          {t('saved', { count: days })}
        </p>
      ) : null}

      {weak ? (
        <p className="mt-1 text-xs text-workspace-secondary" data-testid="exam-first-result-tomorrow">
          {t('tomorrow', { point: pointName(weak, locale) })}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {weak?.start ? (
          <Button
            size="sm"
            disabled={starting}
            onClick={() => void practise(weak)}
            data-testid="exam-first-result-practise"
          >
            {t('practiseWeak')}
          </Button>
        ) : null}
        {onPassport ? (
          <Button size="sm" variant="outline" onClick={onPassport} data-testid="exam-first-result-passport">
            {t('passport')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
