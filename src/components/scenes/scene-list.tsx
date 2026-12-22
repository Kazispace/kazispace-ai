'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight, WandSparkles } from 'lucide-react';

import { useScenesHome } from '@/components/scenes/use-scenes-home';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { isScenarioLocale, sceneCardHref, sceneCustomHref, sceneRecordsHref } from '@/lib/scenario/routes';
import { RadioCover } from '@/components/radio/radio-cover';
import { LiveSection } from '@/components/radio/live-section';
import { useChinaSite } from '@/lib/china-site';
import { isLiveRoomLocale } from '@/lib/radio/routes';
import { ResultBadge, badgeKey } from '@/components/scenes/result-badge';
import type { ScenarioHomeCard, ScenarioLastResult } from '@/types/scenario';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';

/**
 * The Scenes destination (KAZI-1502; kazispace-ui scenario-english.md 0.1, Who sees it · The scene list):
 * Scenario English's scene list. While Scenario English is switched off or not open to the user, the
 * placeholder the destination has had since KAZI-1485 stays: `studio.comingSoon`, nothing to tap.
 *
 * The app draws exactly the cards the server sends, in its order.
 *
 * On the China site, which has no Radio (KAZI-1733; kazispace-ui D70, live-room.md "On the China site"),
 * Live Room's card is at the top of Scenes, above the list. It follows Live Room's own rules (Chinese
 * interface, on and available here), so it can show while the list is a placeholder.
 */
export function SceneList({ locale }: { locale: string }) {
  const tNav = useTranslations('nav');
  const tStudio = useTranslations('studio');
  const t = useTranslations('scenes');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const offered = isScenarioLocale(locale);
  const { home, access, message, reload } = useScenesHome(offered && ready && authenticated);

  // Not a Chinese interface: the app does not ask; the placeholder (Who sees it).
  const placeholder = !offered || access === 'placeholder';
  // "Scenes" as the destination's name while it is a placeholder; the spec's own title once it has a list.
  const title = placeholder ? tNav('scenes') : t('title');
  const liveCard = useChinaSite() === true && isLiveRoomLocale(locale) && ready && authenticated;

  return (
    <div className={cn('h-full overflow-y-auto', RADIO_PAGE)} data-testid="scenes-page">
      <div className="mx-auto max-w-content space-y-4 px-4 py-6">
        <div>
          <h1 className="text-xl font-semibold text-radio-text">{title}</h1>
          {placeholder ? null : <p className="mt-1 text-sm text-radio-secondary">{t('subtitle')}</p>}
        </div>
        {liveCard ? <LiveSection locale={locale} /> : null}
        {placeholder ? (
          <p data-testid="scenes-coming-soon" className="text-sm text-radio-muted">
            {tStudio('comingSoon')}
          </p>
        ) : access === null ? (
          <div aria-busy="true" data-testid="scenes-loading" className="space-y-3">
            <div className="h-20 animate-pulse rounded-xl bg-radio-surface" />
            <div className="h-20 animate-pulse rounded-xl bg-radio-surface" />
          </div>
        ) : access === 'age_required' ? (
          // Age rules (0.10): the server's text in place of the list, and one outlined way to Me. Not an error: no red.
          <div data-testid="scenes-age-required" className="space-y-3">
            <p className="text-sm text-radio-secondary">{message ?? t('unavailable')}</p>
            <Link
              href={`/${locale}/mine`}
              data-testid="scenes-open-me"
              className="inline-flex min-h-11 items-center rounded-lg border border-radio-muted px-3 text-sm text-radio-text hover:bg-radio-surface-raised"
            >
              {t('openMe')}
            </Link>
          </div>
        ) : access === 'error' || !home ? (
          <div data-testid="scenes-error" className="flex items-center gap-3 text-sm text-radio-secondary">
            <span>{t('unavailable')}</span>
            <button
              type="button"
              onClick={reload}
              className="min-h-11 rounded-lg border border-radio-muted text-radio-text px-3 text-sm hover:bg-radio-surface-raised"
            >
              {tStates('retry')}
            </button>
          </div>
        ) : access === 'unavailable' ? (
          <p data-testid="scenes-unavailable" className="text-sm text-radio-secondary">
            {t('unavailable')}
          </p>
        ) : home.cards.length === 0 && !home.custom?.enabled ? (
          <p data-testid="scenes-empty" className="text-sm text-radio-secondary">
            {t('empty')}
          </p>
        ) : (
          <>
            {/* Age rules: a user aged 14 to 17 in rest hours or out of time today. The list stays; Start is disabled
                on every task card. Not an error: no red. */}
            {home.age_gate ? (
              <p role="status" data-testid="scenes-age-gate" className="rounded-xl bg-radio-surface px-4 py-3 text-sm text-radio-text">
                {home.age_gate_message}
              </p>
            ) : null}
            {/* 0 left is not an error: no red (The scene list). The cards still open; Start is disabled there. */}
            {/* KAZI-1539 (0.3): a pill — radio.surface fill, secondary text, the same at 0. */}
            <p className="inline-flex rounded-full bg-radio-surface px-3 py-1 text-xs text-radio-secondary" data-testid="scenes-left">
              {home.sessions_left_today > 0 ? t('left', { n: home.sessions_left_today }) : t('noneLeft')}
            </p>
            {/* Custom scenes (0.11): the way in, above the scene cards; only when the server says it is open.
                KAZI-1744 (0.15): a card that says what it is for: icon, title, pitch, example, chevron. Its accessible
                name is the title and the pitch. */}
            {home.custom?.enabled ? (
              <Link
                href={sceneCustomHref(locale)}
                data-testid="scenes-custom-open"
                aria-label={`${t('custom.open')} ${t('custom.pitch')}`}
                className="flex items-center gap-4 rounded-xl bg-radio-surface p-4 hover:ring-1 hover:ring-radio-muted"
              >
                <span
                  data-testid="scenes-custom-icon"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-radio-surface-raised"
                  aria-hidden
                >
                  <WandSparkles className="h-6 w-6 text-radio-ring" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-base font-semibold text-radio-text">{t('custom.open')}</span>
                  <span className="text-sm text-radio-secondary">{t('custom.pitch')}</span>
                  <span className="text-xs text-radio-muted">{t('custom.example')}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-radio-muted" aria-hidden />
              </Link>
            ) : null}
            <ul className="space-y-3">
              {home.cards.map((card) => (
                <li key={card.key}>
                  <SceneCardRow
                    locale={locale}
                    card={card}
                    last={home.last_results?.[card.key] ?? null}
                    aiBadge={home.availability.aigc_label ?? true}
                  />
                </li>
              ))}
            </ul>
            {/* Custom scenes (0.11): "My scenes", the user's own, newest first, drawn like any scene card. */}
            {home.custom?.enabled && home.custom.cards.length > 0 ? (
              <section className="space-y-3" data-testid="scenes-custom-mine">
                <h2 className="text-sm font-semibold text-radio-text">{t('custom.mine')}</h2>
                <ul className="space-y-3">
                  {home.custom.cards.map((card) => (
                    <li key={card.key}>
                      <SceneCardRow locale={locale} card={card} last={home.last_results?.[card.key] ?? null} aiBadge={false} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {/* KAZI-1539 (0.3): a full-width row with a chevron. */}
            <Link
              href={sceneRecordsHref(locale)}
              data-testid="scenes-records-open"
              className="flex min-h-11 items-center justify-between rounded-xl bg-radio-surface px-4 py-3 text-sm font-medium text-radio-text hover:ring-1 hover:ring-radio-muted"
            >
              {t('records.open')}
              <ChevronRight className="h-4 w-4 text-radio-muted" aria-hidden />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A scene card (Scenario English 0.3, The scene list · Covers · The list's tags, pill and badge; KAZI-1539, D53):
 * the cover on the leading side, the Chinese title with the English one under it, the level tag and turns, and a
 * result badge where the card has a last result. The cover follows the title in the markup (pulled to the front with
 * `order-first`) so its "AI" note is read after the title.
 */
function SceneCardRow({
  locale,
  card,
  last,
  aiBadge,
}: {
  locale: string;
  card: ScenarioHomeCard;
  last: ScenarioLastResult | null;
  aiBadge: boolean;
}) {
  const t = useTranslations('scenes');
  const tPlayer = useTranslations('radio.player');
  return (
    <Link
      href={sceneCardHref(locale, card.key)}
      data-testid="scene-card"
      className="flex items-center gap-3 rounded-xl bg-radio-surface p-3 hover:ring-1 hover:ring-radio-muted"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-radio-text">{card.title_zh}</span>
        <span lang="en" className="line-clamp-2 text-xs text-radio-secondary" data-testid="scene-card-title-en">
          {card.title_en}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-radio-muted">
          <span data-testid="scene-card-level" className="rounded border border-radio-muted px-1.5 py-0.5 text-radio-secondary">
            {t(`cardLevel.${card.level}`)}
          </span>
          <span>{t('turns', { n: card.turns_max })}</span>
        </span>
        {/* A card with no entry shows nothing here: no "not tried yet" (The scene list, Last time). Never red. */}
        {last ? (
          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs" data-testid="scene-card-last">
            <ResultBadge result={last.result} grade={last.grade} label={t(badgeKey(last.result, last.grade))} testId="scene-card-result" />
            <span className="text-radio-muted">{t('goalsMet', { met: last.goals_met, total: last.goals_total })}</span>
          </span>
        ) : null}
      </span>
      <RadioCover
        kind="scene"
        size={64}
        src={card.cover_url}
        aiBadge={aiBadge}
        aiBadgeLabel={tPlayer('aigcCover')}
        className="order-first"
      />
      <ChevronRight className="h-4 w-4 shrink-0 text-radio-muted" aria-hidden />
    </Link>
  );
}
