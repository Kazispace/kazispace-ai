'use client';

/**
 * Listening's History tab (KAZI-1737; kazispace-ui easy-listening.md, "History"): the user's numbers at the
 * top, "play my practice in a row", then one row per time the user checked answers, newest first, in pages
 * of 20 loaded as the user scrolls.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { LoadingBlocks, RegionError } from '@/components/listening/listening-screen';
import { ReplayAll, type ReplayEntry } from '@/components/listening/replay-all';
import { getFunListeningHistory, getFunListeningStats } from '@/lib/fun-listening/api';
import { LISTENING_KIND_KEY, itemTitle, listeningItemHref } from '@/lib/fun-listening/format';
import { listeningWordsHref } from '@/lib/fun-listening/routes';
import type { FunListeningHistoryRow, FunListeningStats } from '@/types/fun-listening';

type List = {
  state: 'loading' | 'error' | 'ready';
  items: FunListeningHistoryRow[];
  next: string | null;
  more: 'idle' | 'loading' | 'error';
};

const EMPTY: List = { state: 'loading', items: [], next: null, more: 'idle' };

const ROW = 'block rounded-xl bg-radio-surface px-4 py-3';

/** A 0–1 share as a whole percent; "—" when nothing was done yet. */
export function shareLabel(share: number | null | undefined): string {
  return share == null ? '—' : String(Math.round(share * 100));
}

/** A row's date in the app language's short date format, in the device's time zone (`created_at` is UTC). */
export function historyDateLabel(createdAt: string, locale: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  try {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch {
    return createdAt.slice(0, 10);
  }
}

/** Practice the user has done and that is still available, once each, in the list's order. */
export function replayEntriesOf(rows: FunListeningHistoryRow[]): ReplayEntry[] {
  const seen = new Set<string>();
  const entries: ReplayEntry[] = [];
  for (const row of rows) {
    if (row.withdrawn || seen.has(row.item_id)) continue;
    seen.add(row.item_id);
    entries.push({ itemId: row.item_id, band: row.band === '-' ? null : row.band, kind: row.kind ?? null });
  }
  return entries;
}

export function HistoryTab({ locale, labelled }: { locale: string; labelled: boolean }) {
  const t = useTranslations('listening');
  const tStates = useTranslations('states');
  const [stats, setStats] = useState<FunListeningStats | null>(null);
  const [list, setList] = useState<List>(EMPTY);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const sentinel = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const gen = ++generation.current;
    setList(EMPTY);
    void Promise.all([getFunListeningStats(), getFunListeningHistory(null)]).then(([s, h]) => {
      if (gen !== generation.current) return;
      if (s.success && s.data && h.success && h.data) {
        setStats(s.data);
        setList({ state: 'ready', items: h.data.items, next: h.data.next_cursor ?? null, more: 'idle' });
      } else {
        setList({ ...EMPTY, state: 'error' });
      }
    });
  }, [attempt]);

  const loadMore = useCallback(() => {
    if (list.state !== 'ready' || list.next == null || list.more === 'loading') return;
    const gen = generation.current;
    const cursor = list.next;
    setList((l) => ({ ...l, more: 'loading' }));
    void getFunListeningHistory(cursor).then((res) => {
      if (gen !== generation.current) return;
      setList((l) =>
        res.success && res.data
          ? { ...l, items: [...l.items, ...res.data.items], next: res.data.next_cursor ?? null, more: 'idle' }
          : { ...l, more: 'error' }
      );
    });
  }, [list.state, list.next, list.more]);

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

  if (list.state === 'loading') return <LoadingBlocks />;
  if (list.state === 'error' || stats == null) {
    return <RegionError testId="listening-history-error" onRetry={() => setAttempt((n) => n + 1)} />;
  }

  // "Questions right: —%" would read wrong: a share with nothing done is the dash alone.
  const share = (key: 'stats.questions' | 'stats.dictation', value: number | null | undefined) =>
    t(key, { percent: shareLabel(value) }).replace(/—\s*%/, '—');
  const replay = replayEntriesOf(list.items);

  return (
    <div className="flex flex-col gap-4 px-4 py-4" data-testid="listening-history">
      <section className="grid grid-cols-2 gap-2 text-sm text-radio-text" data-testid="listening-stats">
        <p className={ROW} data-testid="listening-stats-minutes">
          {t('stats.minutes', { n: stats.listen_minutes })}
        </p>
        <p className={ROW} data-testid="listening-stats-streak">
          {t('stats.streak', { n: stats.streak_days })}
        </p>
        <p className={ROW} data-testid="listening-stats-questions">
          {share('stats.questions', stats.question_accuracy)}
        </p>
        <p className={ROW} data-testid="listening-stats-dictation">
          {share('stats.dictation', stats.dictation_accuracy)}
        </p>
        <Link
          href={listeningWordsHref(locale)}
          className={`${ROW} col-span-2 underline-offset-2 hover:underline`}
          data-testid="listening-stats-words"
        >
          {t('stats.words', { n: stats.vocab_count })}
        </Link>
      </section>

      {replay.length > 0 ? <ReplayAll entries={replay} labelled={labelled} /> : null}

      {list.items.length === 0 ? (
        <p className="py-2 text-sm text-radio-secondary" data-testid="listening-history-empty">
          {t('history.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.items.map((row) => (
            <li key={row.attempt_id}>
              <HistoryRow locale={locale} row={row} />
            </li>
          ))}
          {list.more === 'error' ? (
            <li>
              <button
                type="button"
                onClick={() => setList((l) => ({ ...l, more: 'idle' }))}
                data-testid="listening-history-more-retry"
                className="min-h-11 rounded-lg border border-radio-muted px-3 text-sm text-radio-text"
              >
                {tStates('retry')}
              </button>
            </li>
          ) : null}
          {list.more === 'loading' ? <li aria-busy="true" className="h-16 animate-pulse rounded-xl bg-radio-surface" /> : null}
          <li ref={sentinel} data-testid="listening-history-sentinel" />
        </ul>
      )}
    </div>
  );
}

function HistoryRow({ locale, row }: { locale: string; row: FunListeningHistoryRow }) {
  const t = useTranslations('listening');
  const body = (
    <>
      <p className="text-sm font-medium text-radio-text">{itemTitle(row, locale)}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-radio-muted">
        {row.kind ? <span>{t(`kind.${LISTENING_KIND_KEY[row.kind]}`)}</span> : null}
        {/* A dictation has no level: the server writes "-", which is not shown. */}
        {row.band && row.band !== '-' ? <span data-testid="listening-history-band">{row.band}</span> : null}
        {row.score.total != null ? (
          <span>{t('history.score', { correct: row.score.correct ?? 0, total: row.score.total })}</span>
        ) : null}
        <span>{historyDateLabel(row.created_at, locale)}</span>
        {row.withdrawn ? <span data-testid="listening-history-withdrawn">{t('history.withdrawn')}</span> : null}
      </p>
    </>
  );
  if (row.withdrawn) {
    return (
      <div className={`${ROW} opacity-60`} data-testid={`listening-history-row-${row.attempt_id}`}>
        {body}
      </div>
    );
  }
  return (
    <Link
      // The level the row was done at (none for a dictation), so the page opens on that result.
      href={listeningItemHref(locale, row.item_id, 'history', row.kind === 'dictation' || row.band === '-' ? null : row.band)}
      className={`${ROW} hover:bg-radio-surface-raised`}
      data-testid={`listening-history-row-${row.attempt_id}`}
    >
      {body}
    </Link>
  );
}
