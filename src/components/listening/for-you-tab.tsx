'use client';

/**
 * Listening's For you tab (KAZI-1737; kazispace-ui easy-listening.md, "For you"): one section per kind in
 * the server's order, each with at most 5 cards (the server keeps to that; the app does not cut), then the
 * quotes of the day, always last. One request, no paging.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { PracticeCard, QuoteCard } from '@/components/listening/listening-cards';
import { LoadingBlocks, RegionError } from '@/components/listening/listening-screen';
import { RADIO_ACCENT } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';
import { getFunListeningRecommended } from '@/lib/fun-listening/api';
import { writeAllFilters } from '@/lib/fun-listening/all-filters';
import { LISTENING_KIND_KEY } from '@/lib/fun-listening/format';
import { listeningTabHref } from '@/lib/fun-listening/routes';
import type { FunListeningBand, FunListeningPracticeKind, FunListeningRecommended } from '@/types/fun-listening';

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: FunListeningRecommended };

export function ForYouTab({ locale, band }: { locale: string; band: FunListeningBand | null }) {
  const t = useTranslations('listening');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (band == null) return;
    let live = true;
    setLoad({ state: 'loading' });
    void getFunListeningRecommended(band).then((res) => {
      if (!live) return;
      setLoad(res.success && res.data ? { state: 'ready', data: res.data } : { state: 'error' });
    });
    return () => {
      live = false;
    };
  }, [band, attempt]);

  // "See all" opens All with that kind and the level back at "All"; "See all practice" with both at "All".
  const openAll = useCallback(
    (kind: FunListeningPracticeKind | null) => {
      writeAllFilters({ kind, band: null });
      router.push(listeningTabHref(locale, 'all'));
    },
    [locale, router]
  );

  if (load.state === 'loading') return <LoadingBlocks />;
  if (load.state === 'error') return <RegionError testId="listening-recommended-error" onRetry={() => setAttempt((n) => n + 1)} />;

  const sections = load.data.sections.filter((s) => s.items.length > 0);
  const quotes = load.data.daily_quotes;
  return (
    <div className="flex flex-col gap-6 px-4 py-4" data-testid="listening-recommended">
      {sections.length === 0 ? (
        <section className="flex flex-col items-start gap-3" data-testid="listening-recommended-done">
          <p className="text-sm text-radio-secondary">{t('recommended.done')}</p>
          <button
            type="button"
            onClick={() => openAll(null)}
            data-testid="listening-recommended-go-all"
            className={cn('inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-medium hover:opacity-90', RADIO_ACCENT)}
          >
            {t('recommended.goAll')}
          </button>
        </section>
      ) : (
        sections.map((section) => (
          <section key={section.kind} data-testid={`listening-section-${section.kind}`} aria-labelledby={`listening-section-${section.kind}-title`}>
            <div className="mb-2 flex items-center justify-between">
              <h2 id={`listening-section-${section.kind}-title`} className="text-base font-semibold text-radio-text">
                {t(`kind.${LISTENING_KIND_KEY[section.kind]}`)}
              </h2>
              <Link
                href={listeningTabHref(locale, 'all')}
                onClick={(e) => {
                  e.preventDefault();
                  openAll(section.kind);
                }}
                data-testid={`listening-see-all-${section.kind}`}
                className="inline-flex min-h-11 items-center text-sm text-radio-secondary hover:text-radio-text"
              >
                {tCommon('seeAll')}
              </Link>
            </div>
            <div className="flex flex-col gap-3">
              {section.items.map((item) => (
                <PracticeCard key={item.item_id} locale={locale} item={item} band={band} from="recommended" />
              ))}
            </div>
          </section>
        ))
      )}
      {quotes.length > 0 ? (
        <section data-testid="listening-section-quote" aria-labelledby="listening-section-quote-title">
          <h2 id="listening-section-quote-title" className="mb-2 text-base font-semibold text-radio-text">
            {t('kind.quote')}
          </h2>
          <div className="flex flex-col gap-3">
            {quotes.map((quote) => (
              <QuoteCard key={quote.item_id} locale={locale} quote={quote} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
