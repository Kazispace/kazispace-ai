'use client';

/**
 * The word list (KAZI-1737; kazispace-ui easy-listening.md, "Word list"): the words the user saved from
 * practice pages, newest first, with their Chinese meaning, in pages of 50 loaded as the user scrolls. Each
 * row has a remove button: the row goes at once with no dialog and a `removed` toast; if the request fails
 * the row comes back and the toast is `removeFailed`. Opened from the word count on History; Back returns
 * there.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Trash2 } from 'lucide-react';

import { LoadingBlocks, RegionError } from '@/components/listening/listening-screen';
import { BackLink } from '@/components/navigation/back-link';
import { PlayerShell } from '@/components/radio/player-parts';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { deleteFunListeningVocab, getFunListeningVocab } from '@/lib/fun-listening/api';
import { listeningTabHref } from '@/lib/fun-listening/routes';
import { useUIStore } from '@/lib/store';
import type { FunListeningVocabRow } from '@/types/fun-listening';

type List = {
  state: 'loading' | 'error' | 'ready';
  items: FunListeningVocabRow[];
  next: string | null;
  more: 'idle' | 'loading' | 'error';
};

const EMPTY: List = { state: 'loading', items: [], next: null, more: 'idle' };

export function ListeningWordList({ locale }: { locale: string }) {
  const t = useTranslations('listening');
  const tStates = useTranslations('states');
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const [list, setList] = useState<List>(EMPTY);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const sentinel = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!ready || !authenticated) return;
    const gen = ++generation.current;
    setList(EMPTY);
    void getFunListeningVocab(null).then((res) => {
      if (gen !== generation.current) return;
      if (res.success && res.data) setList({ state: 'ready', items: res.data.items, next: res.data.next_cursor ?? null, more: 'idle' });
      else setList({ ...EMPTY, state: 'error' });
    });
  }, [ready, authenticated, attempt]);

  const loadMore = useCallback(() => {
    if (list.state !== 'ready' || list.next == null || list.more === 'loading') return;
    const gen = generation.current;
    const cursor = list.next;
    setList((l) => ({ ...l, more: 'loading' }));
    void getFunListeningVocab(cursor).then((res) => {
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

  const remove = async (row: FunListeningVocabRow) => {
    const at = list.items.findIndex((w) => w.vocab_id === row.vocab_id);
    setList((l) => ({ ...l, items: l.items.filter((w) => w.vocab_id !== row.vocab_id) }));
    const res = await deleteFunListeningVocab(row.vocab_id);
    if (res.success) {
      showToast(t('words.removed'));
      return;
    }
    // The row comes back where it was.
    setList((l) => {
      if (l.items.some((w) => w.vocab_id === row.vocab_id)) return l;
      const items = [...l.items];
      items.splice(Math.min(Math.max(at, 0), items.length), 0, row);
      return { ...l, items };
    });
    showToast(t('words.removeFailed'), 'error');
  };

  const back = <BackLink tone="radio" href={listeningTabHref(locale, 'history')} label={t('title')} />;
  return (
    <PlayerShell back={back} title={t('words.title')}>
      {list.state === 'loading' ? (
        <LoadingBlocks />
      ) : list.state === 'error' ? (
        <RegionError testId="listening-words-error" onRetry={() => setAttempt((n) => n + 1)} />
      ) : list.items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-radio-secondary" data-testid="listening-words-empty">
          {t('words.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2 px-4 py-4" data-testid="listening-word-list">
          {list.items.map((w) => (
            <li
              key={w.vocab_id}
              className="flex items-center gap-3 rounded-xl bg-radio-surface px-4 py-3"
              data-testid={`listening-word-row-${w.vocab_id}`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-radio-text">{w.term}</p>
                <p className="text-xs text-radio-secondary">{w.gloss_zh}</p>
              </div>
              <button
                type="button"
                onClick={() => void remove(w)}
                aria-label={t('words.remove')}
                data-testid={`listening-word-remove-${w.vocab_id}`}
                className="flex h-11 w-11 items-center justify-center rounded-full text-radio-secondary hover:bg-radio-surface-raised"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
          {list.more === 'error' ? (
            <li>
              <button
                type="button"
                onClick={() => setList((l) => ({ ...l, more: 'idle' }))}
                data-testid="listening-words-more-retry"
                className="min-h-11 rounded-lg border border-radio-muted px-3 text-sm text-radio-text"
              >
                {tStates('retry')}
              </button>
            </li>
          ) : null}
          {list.more === 'loading' ? <li aria-busy="true" className="h-14 animate-pulse rounded-xl bg-radio-surface" /> : null}
          <li ref={sentinel} data-testid="listening-words-sentinel" />
        </ul>
      )}
    </PlayerShell>
  );
}
