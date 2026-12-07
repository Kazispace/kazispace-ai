'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bookmark, Loader2 } from 'lucide-react';

import { ACTION, Skeleton, useEndOfList } from '@/components/messages/community-parts';
import { usePostMarks } from '@/components/messages/post-actions';
import { PostCard } from '@/components/messages/post-card';
import { BackLink } from '@/components/navigation/back-link';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { getFavorites } from '@/lib/messages/api';
import { groupHref, messagesHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import type { CommunityPost } from '@/types/messages';
import Link from 'next/link';
import { LIST_GROUP } from '@/components/messages/list-group';
import { EmptyLine } from '@/components/messages/empty-line';

interface Saved {
  load: 'loading' | 'ready' | 'error';
  items: CommunityPost[];
  next: number | null;
  more: 'idle' | 'loading' | 'error';
}

/**
 * Saved posts (KAZI-1603; messages.md, Saved posts): the posts the user saved, most recently posted first,
 * as in a group's list. A row does not name the post's group: a post carries only its group's id. A saved
 * post the user can no longer read is not listed.
 *
 * A post taken off the list (Save tapped again) stays on screen until the list is next read, so that a slip
 * can be undone. A like here by a user who is not a member of the post's group offers that group.
 */
export function SavedPosts({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const [saved, setSaved] = useState<Saved>({ load: 'loading', items: [], next: null, more: 'idle' });
  const [needJoin, setNeedJoin] = useState<number | null>(null);
  const seq = useRef(0);
  const mediaRetried = useRef(false);
  const mark = usePostMarks(
    (postId, change) => setSaved((cur) => ({ ...cur, items: cur.items.map((p) => (p.id === postId ? { ...p, ...change } : p)) })),
    (post) => setNeedJoin(post.id)
  );

  const read = useCallback(async (opts: { fromMedia?: boolean } = {}) => {
    const mine = ++seq.current;
    const res = await getFavorites(null);
    if (mine !== seq.current) return;
    if (res.success && res.data) {
      if (!opts.fromMedia) mediaRetried.current = false;
      setSaved({ load: 'ready', items: res.data.items ?? [], next: res.data.next_before ?? null, more: 'idle' });
    } else if (res.status === 404) {
      setSaved({ load: 'ready', items: [], next: null, more: 'idle' });
    } else {
      setSaved((cur) => (cur.load === 'ready' ? cur : { load: 'error', items: [], next: null, more: 'idle' }));
    }
  }, []);

  const more = async () => {
    if (saved.load !== 'ready' || saved.next == null || saved.more === 'loading') return;
    const mine = seq.current;
    setSaved((cur) => ({ ...cur, more: 'loading' }));
    const res = await getFavorites(saved.next);
    if (mine !== seq.current) return;
    if (res.success && res.data) {
      const page = res.data;
      setSaved((cur) => {
        const seen = new Set(cur.items.map((p) => p.id));
        return { load: 'ready', items: [...cur.items, ...(page.items ?? []).filter((p) => !seen.has(p.id))], next: page.next_before ?? null, more: 'idle' };
      });
    } else {
      setSaved((cur) => ({ ...cur, more: 'error' }));
    }
  };

  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled) void read();
  }, [enabled, read]);
  const onMediaError = () => {
    if (mediaRetried.current) return;
    mediaRetried.current = true;
    void read({ fromMedia: true });
  };
  const canLoadMore = saved.load === 'ready' && saved.next != null && saved.more === 'idle';
  const sentinel = useEndOfList(canLoadMore, () => void more(), saved.items.length);

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="saved-posts">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={messagesHref(locale)} label={tNav('messages')} />
          <h1 className="pb-3 text-xl font-semibold text-workspace-text">{t('community.saved')}</h1>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {saved.load === 'error' ? (
            <button type="button" onClick={() => void read()} className={ACTION} data-testid="saved-error">
              {tStates('retry')}
            </button>
          ) : saved.load === 'loading' ? (
            <Skeleton testId="saved-loading" />
          ) : saved.items.length === 0 ? (
            <EmptyLine icon={Bookmark} testId="saved-none">
              {t('community.savedNone')}
            </EmptyLine>
          ) : (
            <>
              <ul className={LIST_GROUP}>
                {saved.items.map((post) => (
                  <li key={post.id}>
                    <PostCard
                      locale={locale}
                      post={post}
                      // Whether the user is a member of this post's group is the server's to say.
                      onMark={(m) => void mark(post, m, true)}
                      onMediaError={onMediaError}
                      notice={
                        needJoin === post.id ? (
                          <p className="text-sm text-workspace-secondary" data-testid="saved-join">
                            {t('community.group.joinToTakePart')}{' '}
                            <Link href={groupHref(locale, post.group_id)} onClick={() => markNavIntent()} className="font-medium text-primary hover:underline">
                              {t('community.group.join')}
                            </Link>
                          </p>
                        ) : null
                      }
                    />
                  </li>
                ))}
              </ul>
              {saved.next != null ? (
                <div ref={sentinel} className="flex min-h-11 items-center justify-center" data-testid="saved-more">
                  {saved.more === 'error' ? (
                    <button type="button" onClick={() => void more()} className={ACTION} data-testid="saved-more-retry">
                      {tStates('retry')}
                    </button>
                  ) : saved.more === 'loading' ? (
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
