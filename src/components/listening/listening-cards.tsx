'use client';

/**
 * Easy Listening's cards (KAZI-1737; kazispace-ui easy-listening.md, "For you", "All", "Look"):
 * a practice card and a quote-of-the-day card, on `color.radio.surface`.
 */
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import {
  LISTENING_KIND_KEY,
  attributionText,
  isAdapted,
  itemTitle,
  lengthLabel,
  listeningItemHref,
  releaseDateLabel,
} from '@/lib/fun-listening/format';
import type { ListeningPracticeTab } from '@/lib/fun-listening/routes';
import type { FunListeningBand, FunListeningDailyQuote, FunListeningItemCard } from '@/types/fun-listening';

const CARD = 'block rounded-xl bg-radio-surface px-4 py-3 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-radio-ring';

/**
 * One practice. Title, then the length and the level it will play at (`band_served`); when that is not the
 * level the user picked, `listening.bandFallback` beside it. A dictation shows its own level, never the note.
 * `showKind` adds the kind (All, where cards of every kind are mixed). At the right of the title, the user's own
 * status: `listening.done` once answered, else `listening.listened` once played (browser test 2026-12-24).
 */
export function PracticeCard({
  locale,
  item,
  band,
  from,
  showKind = false,
}: {
  locale: string;
  item: FunListeningItemCard;
  band: FunListeningBand | null;
  from: ListeningPracticeTab;
  showKind?: boolean;
}) {
  const t = useTranslations('listening');
  const fellBack = item.kind !== 'dictation' && band != null && item.band_served !== band;
  return (
    <Link
      // In All the card's level is the list's, not the user's: the page opens at the level the card shows.
      href={listeningItemHref(locale, item.item_id, from, from === 'all' && item.kind !== 'dictation' ? item.band_served : null)}
      className={CARD}
      data-testid={`listening-card-${item.item_id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-radio-text">{itemTitle(item, locale)}</p>
        {item.done ? (
          <span className="shrink-0 text-xs text-radio-secondary" data-testid="listening-card-done">
            {t('done')}
          </span>
        ) : item.listened ? (
          <span className="shrink-0 text-xs text-radio-muted" data-testid="listening-card-listened">
            {t('listened')}
          </span>
        ) : null}
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-radio-muted">
        {showKind ? <span>{t(`kind.${LISTENING_KIND_KEY[item.kind]}`)}</span> : null}
        <span>{lengthLabel(item.duration_ms, locale)}</span>
        <span data-testid="listening-card-band">{item.band_served}</span>
        {fellBack ? <span data-testid="listening-card-fallback">{t('bandFallback', { band })}</span> : null}
      </p>
    </Link>
  );
}

/** One quote of the day: the English, its Chinese, the source and the date as given. Never says done. */
export function QuoteCard({ locale, quote }: { locale: string; quote: FunListeningDailyQuote }) {
  const t = useTranslations('listening');
  const source = attributionText(quote.attribution);
  return (
    <Link
      href={listeningItemHref(locale, quote.item_id, 'recommended')}
      className={CARD}
      data-testid={`listening-quote-${quote.item_id}`}
    >
      <div className="flex items-start gap-2">
        {quote.quote.en ? <p className="flex-1 text-sm font-medium text-radio-text">{quote.quote.en}</p> : <span className="flex-1" />}
        {quote.listened ? (
          <span className="shrink-0 text-xs text-radio-muted" data-testid="listening-quote-listened">
            {t('listened')}
          </span>
        ) : null}
      </div>
      {quote.quote.zh ? <p className="mt-1 text-sm text-radio-secondary">{quote.quote.zh}</p> : null}
      <p className="mt-2 flex flex-wrap gap-x-2 text-xs text-radio-muted">
        {source ? (
          <span data-testid="listening-quote-source">
            {isAdapted(quote.attribution) ? `${t('attribution.adapted')} ` : ''}
            {source}
          </span>
        ) : null}
        <span>{releaseDateLabel(quote.release_date, locale)}</span>
      </p>
    </Link>
  );
}
