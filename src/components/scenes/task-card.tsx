'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Loader2, MessagesSquare, User, type LucideIcon } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { RadioCover } from '@/components/radio/radio-cover';
import { useScenesHome } from '@/components/scenes/use-scenes-home';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { newRadioRequestId } from '@/lib/radio/api';
import { unlockLiveAudio } from '@/lib/radio/live-session';
import {
  SCENARIO_CODE_CARD_UNKNOWN,
  SCENARIO_CODE_DISCLAIMER,
  SCENARIO_CODE_LIMIT,
  SCENARIO_CODE_REFUSED,
  SCENARIO_CODE_AGE_REQUIRED,
  scenarioPauseOf,
  ackScenarioDisclaimer,
  deleteScenarioCustomCard,
  isCustomSceneKey,
  startScenario,
} from '@/lib/scenario/api';
import { labelSep } from '@/lib/scenario/label';
import { isScenarioLocale, scenePlayHref, scenesHref } from '@/lib/scenario/routes';
import { setStartedScene } from '@/lib/scenario/session';
import { useUIStore } from '@/lib/store';
import type { ScenarioCard, ScenarioGoal, ScenarioHomeCard } from '@/types/scenario';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';

/**
 * A scene's task card (KAZI-1502; kazispace-ui scenario-english.md 0.1, The task card · The disclaimer ·
 * Starting a scene): who is who, the two or three things to get done, the useful expressions under the goal
 * they help, what the user can do after it, and Start.
 *
 * Built from the card in `GET scenario/home`, read again when the screen opens so the scenes left and
 * `disclaimer_acked` are current. A card the server no longer sends, Scenario English switched off, or an
 * interface it is not open to: back to the scene list, which follows its own rules for that answer.
 */
export function TaskCard({ locale, cardKey }: { locale: string; cardKey: string }) {
  const t = useTranslations('scenes');
  const tNav = useTranslations('nav');
  const tPlayer = useTranslations('radio.player');
  const tStates = useTranslations('states');
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const offered = isScenarioLocale(locale);
  const { home, access, reload, setHome } = useScenesHome(offered && ready && authenticated);
  // Age rules (0.10): a user aged 14 to 17 in rest hours or out of time today. Start is disabled until
  // `GET scenario/home` no longer has `age_gate` (it is read again when this screen or the app comes back).
  const paused = Boolean(home?.age_gate);

  const [starting, setStarting] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [sheet, setSheet] = useState<'closed' | 'open' | 'saving' | 'failed'>('closed');
  // The request a resend after a network error (or after Agree, for `409 disclaimer_required`) reuses, so a
  // resend never starts a second scene.
  const requestId = useRef<string | null>(null);
  // Custom scenes (0.11): deleting this scene, after a confirmation.
  const [deleting, setDeleting] = useState<'closed' | 'confirm' | 'sending'>('closed');

  // A custom scene (0.11) is one of the user's own cards; it is started like any other.
  const card: ScenarioHomeCard | null =
    home?.cards.find((c) => c.key === cardKey) ?? home?.custom?.cards.find((c) => c.key === cardKey) ?? null;
  const custom = Boolean(card) && isCustomSceneKey(cardKey);
  const goList = () => routerRef.current.replace(scenesHref(locale));
  const goListRef = useRef(goList);
  goListRef.current = goList;
  // Off, not open to this user, not available here, or a card that is no longer offered: back to the list.
  // `age_required` too: the list shows the server's message and the way to Me.
  const leave =
    !offered ||
    access === 'placeholder' ||
    access === 'unavailable' ||
    access === 'age_required' ||
    (access === 'shown' && !card);
  useEffect(() => {
    if (leave) goListRef.current();
  }, [leave]);

  const left = home?.sessions_left_today ?? 0;

  async function start(acked = home?.disclaimer_acked ?? false, afterReuse = false) {
    if (starting || !card || !home) return;
    if (!acked) {
      setSheet('open');
      return;
    }
    requestId.current = requestId.current ?? newRadioRequestId('scn');
    setStarting(true);
    setUnavailable(false);
    const res = await startScenario({ request_id: requestId.current, card_key: card.key });
    setStarting(false);
    if (res.success && res.data) {
      requestId.current = null;
      setStartedScene({ session: res.data, lastResult: home.last_results?.[card.key] ?? null });
      // The scene screen takes the task card's place in history: back from a scene (or its review) never lands
      // on this card (Screens and back).
      router.replace(scenePlayHref(locale));
      return;
    }
    if (res.errorCode === 'NETWORK_ERROR') {
      // Kept: the next Start resends the same request.
      showToast(tStates('retry'), 'error');
      return;
    }
    if (res.status === 409 && res.errorCode === SCENARIO_CODE_DISCLAIMER) {
      // After Agree, the same request is sent again.
      setSheet('open');
      return;
    }
    requestId.current = null;
    if (res.status === 409 && res.errorCode === SCENARIO_CODE_LIMIT) {
      // Back on the task card with "none left"; Start disabled.
      setHome({ ...home, sessions_left_today: 0 });
      return;
    }
    if (res.status === 409) {
      // `request_reused`: a bug in the app (the id was used for another scene). A new id, and one more try
      // (Starting a scene); a second `request_reused` stops there.
      if (!afterReuse) void start(acked, true);
      return;
    }
    if (res.status === 503) {
      // The role cannot be reached right now: said on the card, with retry (which is Start again).
      setUnavailable(true);
      return;
    }
    const pause = scenarioPauseOf(res);
    if (pause) {
      // Found when starting: back on the task card with the server's message; Start disabled.
      setHome({ ...home, age_gate: pause, age_gate_message: res.error ?? null });
      return;
    }
    if (
      (res.status === 403 && (res.errorCode === SCENARIO_CODE_REFUSED || res.errorCode === SCENARIO_CODE_AGE_REQUIRED)) ||
      res.status === 404
    ) {
      // The Scenes destination reads its status again and shows its placeholder.
      reload();
      goList();
      return;
    }
    if (res.status === 422 && res.errorCode === SCENARIO_CODE_CARD_UNKNOWN) {
      // The scene is no longer offered: the list reads `GET scenario/home` again.
      reload();
      goList();
      return;
    }
    // `422 invalid_request` (a bug in the app) and anything else.
    showToast(t('unavailable'), 'error');
  }

  async function agree() {
    setSheet('saving');
    const res = await ackScenarioDisclaimer();
    if (!res.success) {
      setSheet('failed');
      return;
    }
    setSheet('closed');
    if (home) setHome({ ...home, disclaimer_acked: true });
    void start(true);
  }

  async function removeCustom() {
    if (deleting === 'sending') return;
    setDeleting('sending');
    const res = await deleteScenarioCustomCard(cardKey);
    setDeleting('closed');
    if (!res.success) {
      showToast(t('unavailable'), 'error');
      return;
    }
    // The list reads `GET scenario/home` again when it opens; the scene is gone from "My scenes".
    goList();
  }

  const shown = !leave && access === 'shown' && card;

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="scene-task-card">
      <header className="bg-radio-bar">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={scenesHref(locale)} label={tNav('scenes')} tone="scenes" />
        </div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 space-y-5 overflow-y-auto px-4 pb-6 pt-2">
        {leave ? null : access === null ? (
          <div aria-busy="true" data-testid="scene-card-loading" className="space-y-3">
            <div className="h-8 w-2/3 animate-pulse rounded bg-radio-surface" />
            <div className="h-24 animate-pulse rounded-xl bg-radio-surface" />
            <div className="h-24 animate-pulse rounded-xl bg-radio-surface" />
          </div>
        ) : access === 'error' || !card ? (
          <div data-testid="scene-card-error" className="flex items-center gap-3 text-sm text-radio-secondary">
            <span>{t('unavailable')}</span>
            <button
              type="button"
              onClick={reload}
              className="min-h-11 rounded-lg border border-radio-muted text-radio-text px-3 text-sm hover:bg-radio-surface-raised"
            >
              {tStates('retry')}
            </button>
          </div>
        ) : (
          <>
            {/* KAZI-1540 (0.4): the cover beside the titles and the level tag; the cover follows the title in the
                markup (order-first) so its "AI" note is read after the title. */}
            <div className="flex items-center gap-4" data-testid="scene-card-header">
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-semibold text-radio-text">{card.title_zh}</h1>
                <p lang="en" className="mt-1 text-sm text-radio-secondary">
                  {card.title_en}
                </p>
                <span data-testid="scene-card-level" className="mt-2 inline-block rounded border border-radio-muted px-1.5 py-0.5 text-xs text-radio-secondary">
                  {t(`cardLevel.${card.level}`)}
                </span>
              </div>
              <RadioCover
                kind="scene"
                size={96}
                src={card.cover_url}
                aiBadge={home?.availability.aigc_label ?? true}
                aiBadgeLabel={tPlayer('aigcCover')}
                className="order-first"
              />
            </div>
            <dl className="space-y-3 rounded-xl bg-radio-surface p-4 text-sm" data-testid="scene-who">
              <Who icon={User} label={t('card.you')} value={card.learner_role} />
              <Who icon={MessagesSquare} label={t('card.them')} value={card.role_name} />
            </dl>
            <section aria-labelledby="scene-goals">
              <h2 id="scene-goals" className="text-sm font-semibold text-radio-text">
                {t('card.goals')}
              </h2>
              <ol className="mt-2 space-y-3">
                {card.goals.map((goal, i) => (
                  <GoalRow key={goal.key} n={i + 1} goal={goal} card={card} label={t('card.expressions')} />
                ))}
              </ol>
            </section>
            {/* KAZI-1540 (0.4, #122 R2): "after this" in the body, in full — never cut. */}
            <p className="text-sm text-radio-secondary" data-testid="scene-can-do">
              {t('card.canDo')}
              {labelSep(locale)}
              <span lang="en">{card.can_do}</span>
            </p>
            {custom ? (
              <button
                type="button"
                onClick={() => setDeleting('confirm')}
                data-testid="scene-custom-delete"
                className="inline-flex min-h-11 items-center text-sm font-medium text-radio-text underline"
              >
                {t('custom.delete')}
              </button>
            ) : null}
          </>
        )}
      </div>
      {shown ? (
        <footer className="mx-auto w-full max-w-content space-y-2 px-4 py-3">
          {/* KAZI-1540 (0.4): the length, one line just above Start. */}
          {card ? (
            <p className="text-xs text-radio-secondary" data-testid="scene-length">
              {t('turns', { n: card.turns_max })}
              {' · '}
              {t('card.time')}
            </p>
          ) : null}
          {left <= 0 ? (
            // Not an error: no red.
            <p className="text-xs text-radio-secondary" data-testid="scene-none-left">
              {t('noneLeft')}
            </p>
          ) : null}
          {paused ? (
            // Not an error: no red.
            <p role="status" className="text-xs text-radio-secondary" data-testid="scene-age-gate">
              {home?.age_gate_message}
            </p>
          ) : null}
          {unavailable ? (
            <p role="alert" className="text-xs text-radio-secondary" data-testid="scene-start-unavailable">
              {t('unavailable')}
            </p>
          ) : null}
          <button
            type="button"
            disabled={left <= 0 || starting || paused}
            onClick={() => {
              // Inside the tap: the opening may then play at once on the scene screen.
              unlockLiveAudio();
              void start();
            }}
            data-testid="scene-start"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end px-5 py-2 text-sm font-medium text-radio-on-accent ring-2 ring-radio-ring hover:opacity-90 disabled:opacity-50"
          >
            {starting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {unavailable ? tStates('retry') : t('start')}
          </button>
        </footer>
      ) : null}
      <ConfirmDialog
        open={deleting !== 'closed'}
        title={t('custom.deleteTitle')}
        description={t('custom.deleteBody')}
        confirmLabel={t('custom.deleteYes')}
        cancelLabel={t('records.clearNo')}
        tone="radio"
        onConfirm={() => void removeCustom()}
        onCancel={() => deleting !== 'sending' && setDeleting('closed')}
      />
      {sheet !== 'closed' ? (
        <SceneDisclaimerSheet
          state={sheet}
          onAgree={() => {
            unlockLiveAudio();
            void agree();
          }}
          onLater={() => setSheet('closed')}
        />
      ) : null}
    </div>
  );
}

function Who({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      {/* The icon inside the <dt>: a <dl> group may hold only <dt>/<dd> (kazispace-ai #336 R1). */}
      <dt className="flex shrink-0 items-start gap-3 text-radio-muted">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {label}
      </dt>
      <dd lang="en" className="text-radio-text">
        {value}
      </dd>
    </div>
  );
}

/** A goal, numbered, with the useful expressions that help with it under it (`expression.goal` is its `key`). */
function GoalRow({ n, goal, card, label }: { n: number; goal: ScenarioGoal; card: ScenarioCard; label: string }) {
  const expressions = card.target_expressions.filter((e) => e.goal === goal.key);
  return (
    <li className="rounded-xl bg-radio-surface p-3" data-testid="scene-goal">
      <p className="flex items-start gap-3 text-sm text-radio-text">
        {/* KAZI-1540 (0.4): the number in a circle. Decorative: the list is an <ol>, which assistive technology numbers. */}
        <span
          aria-hidden
          data-testid="scene-goal-number"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-radio-muted text-xs text-radio-secondary"
        >
          {n}
        </span>
        <span className="pt-0.5" data-testid="scene-goal-text">
          {goal.text}
        </span>
      </p>
      {expressions.length ? (
        <>
          <p className="ml-9 mt-2 text-xs text-radio-muted">{label}</p>
          {/* KAZI-1540 (0.4): chips, not tap targets — filled, no outline (an outline marks a button in Scenes). */}
          <ul className="ml-9 mt-1.5 flex flex-wrap gap-2">
            {expressions.map((e) => (
              // Shown as written, "..." included: it marks where the user's own words go.
              <li
                key={e.text}
                lang="en"
                className="rounded-full bg-radio-surface-raised px-3 py-1 text-sm text-radio-text"
                data-testid="scene-expression"
              >
                {e.text}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </li>
  );
}

/**
 * The one-time disclaimer (scenario-english.md, The disclaimer): the whole text, the helpline paragraph above
 * the buttons, two buttons of equal weight. It takes focus when it opens and gives it back when it closes.
 */
function SceneDisclaimerSheet({
  state,
  onAgree,
  onLater,
}: {
  state: 'open' | 'saving' | 'failed';
  onAgree: () => void;
  onLater: () => void;
}) {
  const t = useTranslations('scenes.disclaimer');
  const tScenes = useTranslations('scenes');
  const tStates = useTranslations('states');
  const ref = useRef<HTMLDivElement>(null);
  // Focus moves in, is kept inside (Tab), and returns to Start when it closes; Escape is "Not now"
  // (scenario-english.md, Accessibility; #327 review R1).
  useDialogFocusTrap({ open: true, onClose: onLater, dialogRef: ref, initialFocusRef: ref });
  const button = 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-radio-muted text-radio-text px-4 text-sm';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="scene-disclaimer-title"
        data-testid="scene-disclaimer"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-radio-surface p-5 outline-none sm:rounded-2xl"
      >
        <h2 id="scene-disclaimer-title" className="text-base font-semibold text-radio-text">
          {t('title')}
        </h2>
        <p className="mt-3 text-sm text-radio-text">{t('what')}</p>
        <p className="mt-2 text-sm text-radio-text">{t('not')}</p>
        <p className="mt-2 text-sm font-medium text-radio-text" data-testid="scene-disclaimer-help">
          {t('help')}
        </p>
        {state === 'failed' ? (
          // The acknowledgement failed: the sheet stays, nothing starts.
          <div role="alert" className="mt-3 flex items-center gap-3 text-sm text-radio-secondary" data-testid="scene-disclaimer-error">
            <span>{tScenes('unavailable')}</span>
            <button type="button" onClick={onAgree} className={button}>
              {tStates('retry')}
            </button>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onLater} data-testid="scene-disclaimer-later" className={button}>
            {t('later')}
          </button>
          <button type="button" disabled={state === 'saving'} onClick={onAgree} data-testid="scene-disclaimer-agree" className={`${button} disabled:opacity-60`}>
            {state === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t('agree')}
          </button>
        </div>
      </div>
    </div>
  );
}
