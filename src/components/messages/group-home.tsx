'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import {
  ACTION,
  EMPTY_LINE,
  MoreMenu,
  POST_KINDS,
  Sheet,
  Skeleton,
  chipClass,
  groupKindName,
  useEndOfList,
} from '@/components/messages/community-parts';
import { PostCard } from '@/components/messages/post-card';
import { BackLink } from '@/components/navigation/back-link';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import {
  COMMUNITY_CODE_GROUP_LIMIT,
  COMMUNITY_CODE_REMOVED,
  GROUP_SEARCH_MAX,
  getGroup,
  getGroupPosts,
  joinGroup,
  leaveGroup,
} from '@/lib/messages/api';
import { myGroupOfKind, useCommunityStore } from '@/lib/messages/community-store';
import { groupHref, messagesHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { CommunityGroup, CommunityPost } from '@/types/messages';

/** The search waits this long after the last key before asking. */
export const POST_SEARCH_WAIT_MS = 300;

/** All, Popular, or one kind. */
type Filter = 'all' | 'popular' | (string & {});

interface Posts {
  load: 'loading' | 'ready' | 'error';
  items: CommunityPost[];
  next: number | null;
  more: 'idle' | 'loading' | 'error';
}

/**
 * A group's home (KAZI-1603; messages.md, Groups: A group's home, and Posts): the group's name, kind and
 * members, its introduction and rules, the main action for the user's place in it, and its posts, newest
 * first, 20 at a time, with filter chips and a search. Any signed-in user can read; joining is what lets a
 * user write.
 *
 * This part shows no Write a post for a member: writing comes with the writing screens.
 */
export function GroupHome({ locale, id }: { locale: string; id: number | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const showToast = useUIStore((s) => s.showToast);
  const postKinds = useCommunityStore((s) => s.profile?.post_kinds ?? null);
  const [group, setGroup] = useState<CommunityGroup | null>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  /** Learnt from the refused tap; shown for as long as this screen stays open. */
  const [removed, setRemoved] = useState(false);
  const [limit, setLimit] = useState<{ id: number | null; name: string | null } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [posts, setPosts] = useState<Posts>({ load: 'loading', items: [], next: null, more: 'idle' });
  const seq = useRef(0);
  const asked = useRef({ filter: 'all' as Filter, q: '' });
  const mediaRetried = useRef(false);

  const gone = useCallback(() => router.replace(messagesHref(locale)), [locale, router]);

  const readGroup = useCallback(async () => {
    if (id == null) return;
    const res = await getGroup(id);
    if (res.success && res.data) {
      setGroup(res.data);
      setLoad('ready');
    } else if (res.status === 404) {
      // No such group, a group that is closed, or Messages switched off.
      gone();
    } else {
      setLoad((cur) => (cur === 'ready' ? cur : 'error'));
    }
  }, [gone, id]);

  const ask = (of: Filter, query: string, before: number | null) =>
    getGroupPosts(id as number, {
      kind: of === 'all' || of === 'popular' ? null : of,
      hot: of === 'popular',
      q: query,
      before,
    });

  const readPosts = useCallback(
    async (of: Filter, query: string, opts: { fromMedia?: boolean } = {}) => {
      if (id == null) return;
      const mine = ++seq.current;
      asked.current = { filter: of, q: query };
      setPosts((cur) => ({ ...cur, load: 'loading' }));
      const res = await ask(of, query, null);
      if (mine !== seq.current) return;
      if (res.success && res.data) {
        if (!opts.fromMedia) mediaRetried.current = false;
        setPosts({ load: 'ready', items: res.data.items ?? [], next: res.data.next_before ?? null, more: 'idle' });
      } else if (res.status === 404) setPosts({ load: 'ready', items: [], next: null, more: 'idle' });
      else setPosts({ load: 'error', items: [], next: null, more: 'idle' });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ask` reads only `id`
    [id]
  );

  const morePosts = async () => {
    if (posts.load !== 'ready' || posts.next == null || posts.more === 'loading') return;
    const mine = seq.current;
    setPosts((cur) => ({ ...cur, more: 'loading' }));
    const res = await ask(asked.current.filter, asked.current.q, posts.next);
    if (mine !== seq.current) return;
    if (res.success && res.data) {
      const page = res.data;
      setPosts((cur) => {
        const seen = new Set(cur.items.map((p) => p.id));
        return { load: 'ready', items: [...cur.items, ...(page.items ?? []).filter((p) => !seen.has(p.id))], next: page.next_before ?? null, more: 'idle' };
      });
    } else {
      setPosts((cur) => ({ ...cur, more: 'error' }));
    }
  };

  const enabled = ready && authenticated;
  useEffect(() => {
    if (id == null) {
      gone();
      return;
    }
    if (!enabled) return;
    void readGroup();
    // Which kinds the user may see decides the chips.
    if (useCommunityStore.getState().profile == null) void useCommunityStore.getState().loadProfile();
  }, [enabled, gone, id, readGroup]);

  // At once for a chip or the first load; after a pause while the user types.
  const first = useRef(true);
  useEffect(() => {
    if (!enabled || id == null) return;
    if (first.current || asked.current.q === q) {
      first.current = false;
      void readPosts(filter, q);
      return;
    }
    const timer = setTimeout(() => void readPosts(filter, q), POST_SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [enabled, id, filter, q, readPosts]);

  /**
   * A recording that fails to play (its address lasts 15 minutes) makes the list load once more, from its
   * first page, for new addresses; only once, until the list is next read for another reason.
   */
  const onMediaError = () => {
    if (mediaRetried.current) return;
    mediaRetried.current = true;
    void readPosts(asked.current.filter, asked.current.q, { fromMedia: true });
  };

  const canLoadMore = posts.load === 'ready' && posts.next != null && posts.more === 'idle';
  const sentinel = useEndOfList(canLoadMore, () => void morePosts(), posts.items.length);

  const join = async () => {
    if (id == null || !group || busy) return;
    setBusy(true);
    const res = await joinGroup(id);
    if (res.success && res.data) {
      setGroup(res.data);
      void useCommunityStore.getState().loadGroups();
    } else if (res.errorCode === COMMUNITY_CODE_REMOVED) {
      setRemoved(true);
    } else if (res.errorCode === COMMUNITY_CODE_GROUP_LIMIT) {
      // The server names the group in the way, except when two joins land together: then it is taken from
      // the user's own groups, and if none is found there the dialog has no action.
      const named = res.errorDetail ?? {};
      let other =
        typeof named.group_id === 'number' && typeof named.group_name === 'string'
          ? { id: named.group_id, name: named.group_name }
          : null;
      if (!other) {
        await useCommunityStore.getState().loadGroups();
        const found = myGroupOfKind(useCommunityStore.getState().groups.items, group.kind);
        other = found ? { id: found.id, name: found.name } : null;
      }
      setLimit(other ?? { id: null, name: null });
    } else {
      showToast(tStates('retry'), 'error');
    }
    setBusy(false);
  };

  const leave = async () => {
    if (id == null) return;
    setConfirmLeave(false);
    setBusy(true);
    const res = await leaveGroup(id);
    setBusy(false);
    if (res.success && res.data) {
      setGroup(res.data);
      void useCommunityStore.getState().loadGroups();
    } else {
      showToast(tStates('retry'), 'error');
    }
  };

  // Study partner is not among the chips for a user who may not see it; the server leaves those posts out.
  const kinds = POST_KINDS.filter((k) => k !== 'buddy' || postKinds?.includes('buddy'));
  const chips: Filter[] = ['all', 'popular', ...kinds];
  const chipName = (f: Filter) =>
    f === 'all' ? t('community.post.filter.all') : f === 'popular' ? t('community.post.filter.popular') : t(`community.post.kind.${f}`);

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="group-home" data-membership={group?.membership ?? 'none'}>
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4">
          <BackLink href={messagesHref(locale)} label={tNav('messages')} />
          {group?.membership ? (
            <MoreMenu testId="group-more" items={[{ key: 'leave', label: t('community.group.leave'), onSelect: () => setConfirmLeave(true) }]} />
          ) : null}
        </div>
        {group ? (
          <div className="mx-auto w-full max-w-content px-4 pb-3">
            <h1 className="break-words text-xl font-semibold text-workspace-text">{group.name}</h1>
            <p className="mt-0.5 text-sm text-workspace-secondary" data-testid="group-meta">
              {groupKindName(t, group.kind)}
              {' · '}
              {t('community.group.members', { count: group.member_count })}
            </p>
          </div>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {load === 'error' && !group ? (
            <button type="button" onClick={() => void readGroup()} className={ACTION} data-testid="group-home-error">
              {tStates('retry')}
            </button>
          ) : !group ? (
            <Skeleton testId="group-home-loading" />
          ) : (
            <>
              {group.intro ? (
                <p className="whitespace-pre-wrap break-words text-base text-workspace-text" data-testid="group-intro">
                  {group.intro}
                </p>
              ) : null}
              {group.announcement ? (
                <section className="mt-4" aria-labelledby="group-rules" data-testid="group-rules">
                  <h2 id="group-rules" className="mb-1 text-sm font-semibold text-workspace-text">
                    {t('community.group.rules')}
                  </h2>
                  <p className="whitespace-pre-wrap break-words text-sm text-workspace-secondary">{group.announcement}</p>
                </section>
              ) : null}

              <div className="mt-4" data-testid="group-action">
                {removed ? (
                  <p role="alert" className="text-sm text-feedback-error" data-testid="group-removed">
                    {t('community.group.removed')}
                  </p>
                ) : group.membership === 'pending' ? (
                  <p className="text-sm text-workspace-secondary" data-testid="group-waiting">
                    {t('community.group.waiting')}
                  </p>
                ) : group.membership === 'active' ? null : (
                  <Button type="button" onClick={() => void join()} disabled={busy} className="min-h-11 w-full sm:w-auto" data-testid="group-join">
                    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                    {group.join_mode === 'open' ? t('community.group.join') : t('community.group.ask')}
                  </Button>
                )}
              </div>

              <div className="mt-6">
                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" data-testid="post-filters">
                  {chips.map((f) => (
                    <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`post-filter-${f}`} className={chipClass(filter === f)}>
                      {chipName(f)}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={q}
                  onChange={(event) => setQ(event.target.value.slice(0, GROUP_SEARCH_MAX))}
                  maxLength={GROUP_SEARCH_MAX}
                  aria-label={t('community.post.search')}
                  placeholder={t('community.post.search')}
                  data-testid="post-search"
                  className="mt-1 min-h-11 w-full rounded-lg border border-workspace-border bg-workspace-input px-3 text-base text-workspace-text placeholder:text-workspace-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
                <div className="mt-2">
                  {posts.load === 'error' ? (
                    <button type="button" onClick={() => void readPosts(filter, q)} className={ACTION} data-testid="posts-error">
                      {tStates('retry')}
                    </button>
                  ) : posts.load === 'loading' && posts.items.length === 0 ? (
                    <Skeleton testId="posts-loading" />
                  ) : posts.items.length === 0 ? (
                    <p className={EMPTY_LINE} data-testid="posts-none">
                      {t('community.post.none')}
                    </p>
                  ) : (
                    <>
                      <ul className="divide-y divide-workspace-border" aria-busy={posts.load === 'loading'}>
                        {posts.items.map((post) => (
                          <li key={post.id}>
                            <PostCard locale={locale} post={post} onMediaError={onMediaError} />
                          </li>
                        ))}
                      </ul>
                      {posts.next != null ? (
                        <div ref={sentinel} className="flex min-h-11 items-center justify-center" data-testid="posts-more">
                          {posts.more === 'error' ? (
                            <button type="button" onClick={() => void morePosts()} className={ACTION} data-testid="posts-more-retry">
                              {tStates('retry')}
                            </button>
                          ) : posts.more === 'loading' ? (
                            <Loader2 className="h-4 w-4 animate-spin text-workspace-muted" aria-hidden />
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        title={t('community.group.leaveTitle')}
        description={t('community.group.leaveBody')}
        confirmLabel={t('community.group.leaveYes')}
        cancelLabel={t('community.group.leaveNo')}
        onConfirm={() => void leave()}
        onCancel={() => setConfirmLeave(false)}
      />
      {/* Already in a group of this kind: the other group is named and can be opened. The app does not leave it for the user. */}
      <Sheet
        open={limit != null}
        title={limit?.name ? t('community.group.limit', { group: limit.name }) : t('community.group.limitUnnamed')}
        onClose={() => setLimit(null)}
        testId="group-limit"
      >
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setLimit(null)} data-testid="group-limit-close">
            {tCommon('close')}
          </Button>
          {limit?.id != null ? (
            <Link
              href={groupHref(locale, limit.id)}
              onClick={() => {
                markNavIntent();
                setLimit(null);
              }}
              data-testid="group-limit-open"
              className={cn(buttonVariants(), 'min-h-11')}
            >
              {t('community.group.openOther')}
            </Link>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}
