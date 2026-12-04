'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Check, CircleHelp, Contrast, Loader2, X, type LucideIcon } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { newRadioRequestId } from '@/lib/radio/api';
import { SCENARIO_CODE_NO_REVIEW, getScenarioReview, postScenarioEvents } from '@/lib/scenario/api';
import { isScenarioLocale, sceneCardHref, scenesHref } from '@/lib/scenario/routes';
import { finishedSceneFor } from '@/lib/scenario/session';
import { RESULT_KEY, ResultBadge, badgeKey } from '@/components/scenes/result-badge';
import type { ScenarioGoalLevel, ScenarioReview, ScenarioReviewGoal } from '@/types/scenario';
import { RADIO_ACCENT, RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';

/** `pending` with no `retry_after_ms`, or the network failed: ask again after this. */
export const REVIEW_POLL_MS = 1_500;
/** Network failures in a row before the review says it cannot be read. */
export const REVIEW_NETWORK_TRIES = 4;

/** Kept here for callers that imported it before the badge had its own file. */
export { RESULT_KEY };
const LEVEL_KEY: Record<ScenarioGoalLevel, string> = {
  met: 'goal.met',
  partial: 'goal.partial',
  not_met: 'goal.notMet',
  unknown: 'goal.unknown',
};
/** A mark and its label text, never colour alone (Accessibility). */
/** One icon set, one size, on the text's line (KAZI-1537: the ◐ glyph was smaller than ✓ and sat low). */
const LEVEL_MARK: Record<ScenarioGoalLevel, LucideIcon> = { met: Check, partial: Contrast, not_met: X, unknown: CircleHelp };

type State =
  | { kind: 'pending' }
  | { kind: 'review'; review: ScenarioReview }
  | { kind: 'none' }
  | { kind: 'error' };

/**
 * A scene's review (KAZI-1502; kazispace-ui scenario-english.md 0.1, Review · Result labels): goal by goal
 * what was done, with the user's own words as evidence, and up to three better ways to say something. Never a
 * score out of 100, never an exam or CEFR level.
 *
 * The app shows what it is sent: a scene whose result is not shown (`result` and `goals` null) still has its
 * fixes and expressions, and nothing is said about what is missing.
 */
export function SceneReview({ locale, sessionId, cardKey = null }: { locale: string; sessionId: string; cardKey?: string | null }) {
  const t = useTranslations('scenes');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const [state, setState] = useState<State>({ kind: 'pending' });
  const [attempt, setAttempt] = useState(0);
  // What the scene handed over (in memory): the card, and how its last scene came out before this one.
  const finished = finishedSceneFor(sessionId);
  // "Practise this scene again" needs the card: from the scene just finished, or from the records row that opened this.
  const againKey = finished?.cardKey ?? cardKey;
  const offered = isScenarioLocale(locale);

  useEffect(() => {
    if (!offered) return;
    let gone = false;
    setState({ kind: 'pending' });
    void (async () => {
      let failures = 0;
      while (!gone) {
        const res = await getScenarioReview(sessionId);
        if (gone) return;
        if (res.success && res.data) {
          if (res.data.status !== 'pending') {
            setState({ kind: 'review', review: res.data });
            return;
          }
          failures = 0;
          await new Promise((r) => setTimeout(r, res.data?.retry_after_ms ?? REVIEW_POLL_MS));
          continue;
        }
        if (res.status === 409 && res.errorCode === SCENARIO_CODE_NO_REVIEW) {
          // Nothing was said, or the scene ended in care.
          setState({ kind: 'none' });
          return;
        }
        failures += 1;
        if (res.errorCode !== 'NETWORK_ERROR' || failures >= REVIEW_NETWORK_TRIES) {
          setState({ kind: 'error' });
          return;
        }
        await new Promise((r) => setTimeout(r, REVIEW_POLL_MS));
      }
    })();
    return () => {
      gone = true;
    };
  }, [sessionId, attempt, offered]);

  const again = useRef(false);
  const onAgain = () => {
    // Reported once, for the scene just reviewed; best effort.
    if (again.current) return;
    again.current = true;
    const events = [{ client_event_id: newRadioRequestId('ev'), kind: 'scenario_retry' as const }];
    void postScenarioEvents(sessionId, events).catch(() => undefined);
  };

  const listHref = scenesHref(locale);
  const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-radio-muted text-radio-text px-4 text-sm hover:bg-radio-surface-raised';
  // Scenario English 0.6, Review layout: "again" is the screen's one primary action.
  const primary = cn('inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium hover:opacity-90', RADIO_ACCENT);
  const review = state.kind === 'review' ? state.review : null;

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="scene-review" data-state={state.kind}>
      <header className="bg-radio-bar">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={listHref} label={tNav('scenes')} tone="scenes" />
        </div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 space-y-5 overflow-y-auto px-4 pb-6 pt-2">
        {/* Exactly one page heading in every state, read but not drawn (Scenario English 0.7, Review: Page heading; KAZI-1545). */}
        <h1 className="sr-only" data-testid="scene-review-heading">
          {t('review.title')}
        </h1>
        {!offered ? null : state.kind === 'pending' ? (
          <p role="status" className="flex items-center gap-2 text-sm text-radio-secondary" data-testid="scene-review-wait">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('review.wait')}
          </p>
        ) : state.kind === 'none' ? (
          <>
            <p className="text-sm text-radio-secondary" data-testid="scene-review-none">
              {t('review.none')}
            </p>
            <Link href={listHref} className={button} data-testid="scene-review-done">
              {t('done')}
            </Link>
          </>
        ) : state.kind === 'error' || !review ? (
          <div className="flex items-center gap-3 text-sm text-radio-secondary" data-testid="scene-review-error">
            <span>{t('unavailable')}</span>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={button}>
              {tStates('retry')}
            </button>
          </div>
        ) : (
          <>
            <ReviewSummary review={review} lastResult={finished?.lastResult ?? null} />
            {review.goals ? (
              <ul className="space-y-3" data-testid="scene-review-goals">
                {review.goals.map((goal) => (
                  <GoalRow key={goal.key} goal={goal} />
                ))}
              </ul>
            ) : null}
            {review.status === 'failed' ? (
              <section data-testid="scene-review-failed">
                <p className="text-sm text-radio-secondary">{t('review.failed')}</p>
                <h2 className="mt-3 text-sm font-semibold text-radio-text">{t('review.yourLines')}</h2>
                <ul className="mt-2 space-y-1">
                  {review.lines.map((said, i) => (
                    <li key={i} lang="en" className="text-sm text-radio-secondary">
                      {said}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <>
                {review.fixes.length ? (
                  <section aria-labelledby="scene-review-fixes" data-testid="scene-review-fixes">
                    <h2 id="scene-review-fixes" className="text-sm font-semibold text-radio-text">
                      {t('review.fixes')}
                    </h2>
                    <ul className="mt-2 space-y-3">
                      {review.fixes.slice(0, 3).map((fix, i) => (
                        <li key={i} className="rounded-xl bg-radio-surface p-3" data-testid="scene-review-fix">
                          <p lang="en" className="text-sm text-radio-muted">
                            {fix.said}
                          </p>
                          {/* Not struck through: it is the user's line, not a mistake to cross out (0.6). */}
                          <p lang="en" className="mt-1 text-base font-semibold text-radio-text" data-testid="scene-review-better">
                            {fix.better}
                          </p>
                          <p className="mt-1.5 text-xs text-radio-secondary">{fix.why_zh}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {review.expressions.length ? (
                  <section aria-labelledby="scene-review-expressions" data-testid="scene-review-expressions">
                    <h2 id="scene-review-expressions" className="text-sm font-semibold text-radio-text">
                      {t('review.expressions')}
                    </h2>
                    {/* Filled chips, as on the task card: not tap targets (0.6). */}
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {review.expressions.map((e) => (
                        <li key={e.text} lang="en" className="rounded-full bg-radio-surface-raised px-3 py-1 text-sm text-radio-text" data-testid="scene-review-expression">
                          {e.text}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </>
            )}
            <div className="flex flex-col gap-2">
              {againKey ? (
                <Link href={sceneCardHref(locale, againKey)} onClick={onAgain} className={primary} data-testid="scene-review-again">
                  {t('review.again')}
                </Link>
              ) : null}
              <Link href={listHref} className={button} data-testid="scene-review-other">
                {t('review.other')}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The summary card (Scenario English 0.6, Review layout): the goals-done ring, the result badge, the goals-met
 * count and "last time". Each piece is left out when its data is; with none of them, the card is.
 */
function ReviewSummary({ review, lastResult }: { review: ScenarioReview; lastResult: { goals_met: number; goals_total: number } | null }) {
  const t = useTranslations('scenes');
  const goals = review.goals ?? null;
  if (!review.result && !goals) return null;
  // The same count the records keep: goals whose level is `met`.
  const met = goals ? goals.filter((g) => g.level === 'met').length : 0;
  return (
    <section className="flex items-center gap-4 rounded-xl bg-radio-surface p-4" data-testid="scene-review-summary">
      {goals ? <GoalsRing met={met} total={goals.length} /> : null}
      <div className="min-w-0 flex-1 space-y-1.5">
        {review.result ? (
          // `cannot_judge` is not a failure and is not drawn as one: no red (Result labels).
          // Not a heading (0.7): the page heading is `scenes.review.title`.
          <div data-testid="scene-review-result">
            <ResultBadge result={review.result} grade={review.grade} label={t(badgeKey(review.result, review.grade))} testId="scene-review-result-badge" className="px-2.5 py-1 text-sm font-medium" />
          </div>
        ) : null}
        {goals ? (
          <p className="text-sm font-medium text-radio-text" data-testid="scene-review-count">
            {t('goalsMet', { met, total: goals.length })}
          </p>
        ) : null}
        {lastResult && goals ? (
          <p className="text-xs text-radio-muted" data-testid="scene-review-last-time">
            {t('review.lastTime', { met: lastResult.goals_met, total: lastResult.goals_total })}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** Decorative: `scenes.goalsMet` says the same in words. One colour for every result, never red. */
function GoalsRing({ met, total }: { met: number; total: number }) {
  const r = 20;
  const length = 2 * Math.PI * r;
  const share = total > 0 ? Math.min(met, total) / total : 0;
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" className="shrink-0 -rotate-90" aria-hidden data-testid="scene-review-ring" data-share={share.toFixed(2)}>
      <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" className="stroke-radio-surface-raised" />
      {share > 0 ? (
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${share * length} ${length}`}
          className="stroke-radio-progress"
        />
      ) : null}
    </svg>
  );
}

function GoalRow({ goal }: { goal: ScenarioReviewGoal }) {
  const t = useTranslations('scenes');
  const level = goal.level ?? null;
  // `reason` is a code for KaziSpace's use and is never shown.
  const evidence = level === 'unknown' ? null : goal.evidence || null;
  return (
    <li className="rounded-xl bg-radio-surface p-3" data-testid="scene-review-goal" data-level={level ?? ''}>
      <p className="text-sm text-radio-text">{goal.text}</p>
      {level ? (
        // A status chip: mark and words, the same for every level apart from them (0.6). Not a tap target.
        <p className="mt-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full bg-radio-surface-raised px-2.5 py-0.5 text-xs font-medium text-radio-text"
            data-testid="scene-review-level"
          >
            <LevelMark level={level} />
            {t(LEVEL_KEY[level])}
          </span>
        </p>
      ) : null}
      {evidence ? (
        // The user's own line, as a quote; the bar on the leading (logical start) edge (#338 R1).
        <blockquote lang="en" className="mt-2 border-s-2 border-radio-muted ps-3 text-sm text-radio-secondary" data-testid="scene-review-evidence">
          {evidence}
        </blockquote>
      ) : level === 'not_met' ? (
        // Not the user's words: no quote bar.
        <p className="mt-2 text-sm text-radio-muted" data-testid="scene-review-evidence">
          {t('review.neverSaid')}
        </p>
      ) : level === 'unknown' ? (
        <p className="mt-2 text-sm text-radio-muted" data-testid="scene-review-evidence">
          {t('review.unknown')}
        </p>
      ) : null}
    </li>
  );
}

function LevelMark({ level }: { level: ScenarioGoalLevel }) {
  const Icon = LEVEL_MARK[level];
  return <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden data-testid="scene-review-mark" data-mark={level} />;
}
