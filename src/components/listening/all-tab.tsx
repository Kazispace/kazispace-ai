'use client';

/**
 * Listening's All tab (KAZI-1737; kazispace-ui easy-listening.md, "All"): every released practice, newest
 * first, in pages of 20 loaded as the user scrolls. Two rows of filters, one choice each: the kind (the
 * three practice kinds; Quote of the day is not a practice) and the level. Both start at "All" and are kept
 * while the user is in Listening.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { PracticeCard } from '@/components/listening/listening-cards';
import { LoadingBlocks, RegionError } from '@/components/listening/listening-screen';
import { cn } from '@/lib/utils';
import { getFunListeningItems } from '@/lib/fun-listening/api';
import { readAllFilters, writeAllFilters, type ListeningAllFilters } from '@/lib/fun-listening/all-filters';
import { LISTENING_KIND_KEY } from '@/lib/fun-listening/format';
import {
  FUN_LISTENING_BANDS,
  type FunListeningBand,
  type FunListeningItemCard,
  type FunListeningPracticeKind,
} from '@/types/fun-listening';

const PRACTICE_KINDS: readonly FunListeningPracticeKind[] = ['scene_dialogue', 'life_explainer', 'dictation'];

type List = {
  state: 'loading' | 'error' | 'ready';
  items: FunListeningItemCard[];
  next: string | null;
  more: 'idle' | 'loading' | 'error';
};

const EMPTY: List = { state: 'loading', items: [], next: null, more: 'idle' };

/**
 * `band` is the level the user picked. All draws no "No C1 level" note: `GET items` serves the server's
 * `default_band` (no filter) or the filter's level, never the picked one, so its answer cannot tell whether
 * the picked level is missing (#395 review).
 */
export function AllTab({ locale }: { locale: string; band: FunListeningBand | null }) {
  const t = useTranslations('listening');
  const tStates = useTranslations('states');
  const [filters, setFilters] = useState<ListeningAllFilters>(() => readAllFilters());
  const [list, setList] = useState<List>(EMPTY);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const choose = (next: ListeningAllFilters) => {
    writeAllFilters(next);
    setFilters(next);
  };

  // The first page, again whenever a filter changes.
  useEffect(() => {
    const gen = ++generation.current;
    setList(EMPTY);
    void getFunListeningItems({ kind: filters.kind, band: filters.band, cursor: null }).then((res) => {
      if (gen !== generation.current) return;
      if (res.success && res.data) {
        setList({ state: 'ready', items: res.data.items, next: res.data.next_cursor ?? null, more: 'idle' });
      } else {
        setList({ ...EMPTY, state: 'error' });
      }
    });
  }, [filters.kind, filters.band, attempt]);

  const loadMore = useCallback(() => {
    if (list.state !== 'ready' || list.next == null || list.more === 'loading') return;
    const gen = generation.current;
    const cursor = list.next;
    setList((l) => ({ ...l, more: 'loading' }));
    void getFunListeningItems({ kind: filters.kind, band: filters.band, cursor }).then((res) => {
      if (gen !== generation.current) return;
      setList((l) =>
        res.success && res.data
          ? { ...l, items: [...l.items, ...res.data.items], next: res.data.next_cursor ?? null, more: 'idle' }
          : { ...l, more: 'error' }
      );
    });
  }, [list.state, list.next, list.more, filters.kind, filters.band]);

  // The next 20 when the user reaches the end of the list. After a failure the user asks again.
  const canLoadMore = list.state === 'ready' && list.next != null && list.more === 'idle';
  useEffect(() => {
    const el = sentinel.current;
    if (!canLoadMore || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [canLoadMore, loadMore, list.items.length]);

  return (
    <div className="flex flex-col gap-4 px-4 py-4" data-testid="listening-all">
      <FilterRow
        testId="listening-filter-kind"
        options={[
          { value: null, label: t('filter.all') },
          ...PRACTICE_KINDS.map((k) => ({ value: k, label: t(`kind.${LISTENING_KIND_KEY[k]}`) })),
        ]}
        chosen={filters.kind}
        onChoose={(kind) => choose({ ...filters, kind: kind as FunListeningPracticeKind | null })}
      />
      <FilterRow
        testId="listening-filter-band"
        options={[{ value: null, label: t('filter.all') }, ...FUN_LISTENING_BANDS.map((b) => ({ value: b, label: b }))]}
        chosen={filters.band}
        onChoose={(b) => choose({ ...filters, band: b as FunListeningBand | null })}
      />
      {list.state === 'loading' ? (
        <div className="-mx-4">
          <LoadingBlocks />
        </div>
      ) : list.state === 'error' ? (
        <div className="-mx-4">
          <RegionError testId="listening-all-error" onRetry={() => setAttempt((n) => n + 1)} />
        </div>
      ) : list.items.length === 0 ? (
        <p className="py-2 text-sm text-radio-secondary" data-testid="listening-all-empty">
          {t('all.empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {list.items.map((item) => (
            <PracticeCard key={item.item_id} locale={locale} item={item} band={null} from="all" showKind showDone />
          ))}
          {list.more === 'error' ? (
            <button
              type="button"
              onClick={() => {
                setList((l) => ({ ...l, more: 'idle' }));
              }}
              data-testid="listening-all-more-retry"
              className="min-h-11 self-start rounded-lg border border-radio-muted px-3 text-sm text-radio-text"
            >
              {tStates('retry')}
            </button>
          ) : null}
          {list.more === 'loading' ? <div aria-busy="true" className="h-20 animate-pulse rounded-xl bg-radio-surface" /> : null}
          <div ref={sentinel} data-testid="listening-all-sentinel" />
        </div>
      )}
    </div>
  );
}

/** One row of filter chips: one choice, shown by `aria-pressed` and the chip's fill (Look: Filters). */
function FilterRow({
  testId,
  options,
  chosen,
  onChoose,
}: {
  testId: string;
  options: { value: string | null; label: string }[];
  chosen: string | null;
  onChoose: (value: string | null) => void;
}) {
  return (
    <div role="group" data-testid={testId} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === chosen;
        return (
          <button
            key={o.value ?? 'all'}
            type="button"
            aria-pressed={on}
            onClick={() => onChoose(o.value)}
            data-testid={`${testId}-${o.value ?? 'all'}`}
            className={cn(
              'min-h-9 rounded-full border border-radio-muted px-3 text-sm',
              on ? 'bg-radio-surface-raised text-radio-text' : 'text-radio-secondary'
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
