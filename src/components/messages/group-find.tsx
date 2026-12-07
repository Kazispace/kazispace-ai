'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, SearchX } from 'lucide-react';

import { ACTION, Skeleton, chipClass, useEndOfList } from '@/components/messages/community-parts';
import { GroupRow } from '@/components/messages/community-tab';
import { BackLink } from '@/components/navigation/back-link';
import { buttonVariants } from '@/components/ui/button';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { GROUP_SEARCH_MAX, isMessagesOff, searchGroups } from '@/lib/messages/api';
import { useCommunityStore } from '@/lib/messages/community-store';
import { groupRequestHref, messagesHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { cn } from '@/lib/utils';
import type { CommunityGroup, GroupKind } from '@/types/messages';
import { LIST_GROUP } from '@/components/messages/list-group';
import { EmptyLine } from '@/components/messages/empty-line';

const KINDS: readonly GroupKind[] = ['university', 'city'];
/** The search waits this long after the last key before asking. */
export const GROUP_SEARCH_WAIT_MS = 300;

/**
 * Finding a group (KAZI-1603; messages.md, Groups: Finding a group): a search field and two filters,
 * University and City or region. The search looks in the group's name, its English name and its region.
 * Nothing found: one line, and Ask for a new group for an adult.
 */
export function GroupFind({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const adult = useCommunityStore((s) => s.profile?.age_band === 'adult');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<GroupKind | null>(null);
  const [list, setList] = useState<{ load: 'loading' | 'ready' | 'error'; items: CommunityGroup[]; next: number | null; more: 'idle' | 'loading' | 'error' }>(
    { load: 'loading', items: [], next: null, more: 'idle' }
  );
  const seq = useRef(0);
  const asked = useRef({ q: '', kind: null as GroupKind | null });

  const search = useCallback(async (query: string, of: GroupKind | null) => {
    const mine = ++seq.current;
    asked.current = { q: query, kind: of };
    setList((cur) => ({ ...cur, load: 'loading' }));
    const res = await searchGroups({ q: query, kind: of, before: null });
    if (mine !== seq.current) return;
    if (res.success && res.data) setList({ load: 'ready', items: res.data.items ?? [], next: res.data.next_before ?? null, more: 'idle' });
    else if (isMessagesOff(res)) setList({ load: 'ready', items: [], next: null, more: 'idle' });
    else setList({ load: 'error', items: [], next: null, more: 'idle' });
  }, []);

  const more = async () => {
    if (list.load !== 'ready' || list.next == null || list.more === 'loading') return;
    const mine = seq.current;
    setList((cur) => ({ ...cur, more: 'loading' }));
    const res = await searchGroups({ ...asked.current, before: list.next });
    if (mine !== seq.current) return;
    if (res.success && res.data) {
      const page = res.data;
      setList((cur) => {
        const seen = new Set(cur.items.map((g) => g.id));
        return { load: 'ready', items: [...cur.items, ...(page.items ?? []).filter((g) => !seen.has(g.id))], next: page.next_before ?? null, more: 'idle' };
      });
    } else {
      setList((cur) => ({ ...cur, more: 'error' }));
    }
  };

  const enabled = ready && authenticated;
  useEffect(() => {
    if (!enabled) return;
    // Whether to offer Ask for a new group.
    if (useCommunityStore.getState().profile == null) void useCommunityStore.getState().loadProfile();
  }, [enabled]);
  // At once for a filter or the first load; after a pause while the user types.
  const first = useRef(true);
  useEffect(() => {
    if (!enabled) return;
    if (first.current || asked.current.q === q) {
      first.current = false;
      void search(q, kind);
      return;
    }
    const timer = setTimeout(() => void search(q, kind), GROUP_SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [enabled, q, kind, search]);

  const canLoadMore = list.load === 'ready' && list.next != null && list.more === 'idle';
  const sentinel = useEndOfList(canLoadMore, () => void more(), list.items.length);

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="group-find">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={messagesHref(locale)} label={tNav('messages')} />
          <h1 className="pb-3 text-xl font-semibold text-workspace-text">{t('community.group.find')}</h1>
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value.slice(0, GROUP_SEARCH_MAX))}
            maxLength={GROUP_SEARCH_MAX}
            aria-label={t('community.group.search')}
            placeholder={t('community.group.search')}
            data-testid="group-search"
            className="min-h-11 w-full rounded-lg border border-workspace-border bg-workspace-input px-3 text-base text-workspace-text placeholder:text-workspace-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
          <div className="flex gap-2 py-3">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind((cur) => (cur === k ? null : k))}
                data-testid={`group-filter-${k}`}
                className={chipClass(kind === k)}
              >
                {t(`community.group.kind.${k}`)}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {list.load === 'error' ? (
            <button type="button" onClick={() => void search(q, kind)} className={ACTION} data-testid="group-find-error">
              {tStates('retry')}
            </button>
          ) : list.load === 'loading' && list.items.length === 0 ? (
            <Skeleton testId="group-find-loading" />
          ) : list.items.length === 0 ? (
            <div data-testid="group-find-none">
              <EmptyLine icon={SearchX} className="mb-3">{t('community.group.noneFound')}</EmptyLine>
              {/* For adults only: the app does not show the action to anyone else. */}
              {adult ? (
                <Link
                  href={groupRequestHref(locale)}
                  onClick={() => markNavIntent()}
                  data-testid="group-request-new"
                  className={cn(buttonVariants({ variant: 'outline' }), 'mt-3 min-h-11')}
                >
                  {t('community.request.new')}
                </Link>
              ) : null}
            </div>
          ) : (
            <>
              <ul className={LIST_GROUP} aria-busy={list.load === 'loading'}>
                {list.items.map((group) => (
                  <li key={group.id}>
                    <GroupRow locale={locale} group={group} />
                  </li>
                ))}
              </ul>
              {list.next != null ? (
                <div ref={sentinel} className="flex min-h-11 items-center justify-center" data-testid="group-find-more">
                  {list.more === 'error' ? (
                    <button type="button" onClick={() => void more()} className={ACTION} data-testid="group-find-more-retry">
                      {tStates('retry')}
                    </button>
                  ) : list.more === 'loading' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-workspace-muted" aria-hidden />
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
