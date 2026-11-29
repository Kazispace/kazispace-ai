'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';

import { useScenesHome } from '@/components/scenes/use-scenes-home';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { isScenarioLocale, sceneCardHref, sceneRecordsHref } from '@/lib/scenario/routes';
import type { ScenarioCard, ScenarioLastResult, ScenarioResult } from '@/types/scenario';

const RESULT_KEY: Record<ScenarioResult, string> = {
  passed: 'result.passed',
  not_done: 'result.notDone',
  cannot_judge: 'result.cannotJudge',
};

/**
 * The Scenes destination (KAZI-1502; kazispace-ui scenario-english.md 0.1, Who sees it · The scene list):
 * Scenario English's scene list. While Scenario English is switched off or not open to the user, the
 * placeholder the destination has had since KAZI-1485 stays: `studio.comingSoon`, nothing to tap.
 *
 * The app draws exactly the cards the server sends, in its order.
 */
export function SceneList({ locale }: { locale: string }) {
  const tNav = useTranslations('nav');
  const tStudio = useTranslations('studio');
  const t = useTranslations('scenes');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const offered = isScenarioLocale(locale);
  const { home, access, reload } = useScenesHome(offered && ready && authenticated);

  // Not a Chinese interface: the app does not ask; the placeholder (Who sees it).
  const placeholder = !offered || access === 'placeholder';
  // "Scenes" as the destination's name while it is a placeholder; the spec's own title once it has a list.
  const title = placeholder ? tNav('scenes') : t('title');

  return (
    <div className="h-full overflow-y-auto bg-gray-bg" data-testid="scenes-page">
      <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
        <div>
          <h1 className="text-xl font-semibold text-workspace-text">{title}</h1>
          {placeholder ? null : <p className="mt-1 text-sm text-workspace-secondary">{t('subtitle')}</p>}
        </div>
        {placeholder ? (
          <p data-testid="scenes-coming-soon" className="text-sm text-workspace-muted">
            {tStudio('comingSoon')}
          </p>
        ) : access === null ? (
          <div aria-busy="true" data-testid="scenes-loading" className="space-y-3">
            <div className="h-20 animate-pulse rounded-xl bg-workspace-hover" />
            <div className="h-20 animate-pulse rounded-xl bg-workspace-hover" />
          </div>
        ) : access === 'error' || !home ? (
          <div data-testid="scenes-error" className="flex items-center gap-3 text-sm text-workspace-secondary">
            <span>{t('unavailable')}</span>
            <button
              type="button"
              onClick={reload}
              className="min-h-11 rounded-lg border border-workspace-border px-3 text-sm hover:bg-workspace-hover"
            >
              {tStates('retry')}
            </button>
          </div>
        ) : access === 'unavailable' ? (
          <p data-testid="scenes-unavailable" className="text-sm text-workspace-secondary">
            {t('unavailable')}
          </p>
        ) : home.cards.length === 0 ? (
          <p data-testid="scenes-empty" className="text-sm text-workspace-secondary">
            {t('empty')}
          </p>
        ) : (
          <>
            {/* 0 left is not an error: no red (The scene list). The cards still open; Start is disabled there. */}
            <p className="text-xs text-workspace-secondary" data-testid="scenes-left">
              {home.sessions_left_today > 0 ? t('left', { n: home.sessions_left_today }) : t('noneLeft')}
            </p>
            <ul className="space-y-3">
              {home.cards.map((card) => (
                <li key={card.key}>
                  <SceneCardRow locale={locale} card={card} last={home.last_results?.[card.key] ?? null} />
                </li>
              ))}
            </ul>
            <Link href={sceneRecordsHref(locale)} data-testid="scenes-records-open" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
              {t('records.open')}
            </Link>
          </>
        )}
      </main>
    </div>
  );
}

function SceneCardRow({ locale, card, last }: { locale: string; card: ScenarioCard; last: ScenarioLastResult | null }) {
  const t = useTranslations('scenes');
  return (
    <Link
      href={sceneCardHref(locale, card.key)}
      data-testid="scene-card"
      className="flex items-center gap-3 rounded-xl border border-workspace-border bg-workspace-bg p-4 hover:bg-workspace-hover"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-workspace-text">{card.title_zh}</span>
        <span className="mt-1 block text-xs text-workspace-secondary">
          <span data-testid="scene-card-level">{t(`cardLevel.${card.level}`)}</span>
          {' · '}
          {t('turns', { n: card.turns_max })}
        </span>
        {/* A card with no entry shows nothing here: no "not tried yet" (The scene list, Last time). */}
        {last ? (
          <span className="mt-1 block text-xs text-workspace-muted" data-testid="scene-card-last">
            {t(RESULT_KEY[last.result])}
            {' · '}
            {t('goalsMet', { met: last.goals_met, total: last.goals_total })}
          </span>
        ) : null}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-workspace-muted" aria-hidden />
    </Link>
  );
}
