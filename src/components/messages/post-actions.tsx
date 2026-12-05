'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Bookmark, Heart, MessageCircle } from 'lucide-react';

import { COMMUNITY_CODE_NOT_MEMBER, setPostMark, type PostMark } from '@/lib/messages/api';
import { postHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { CommunityPost } from '@/types/messages';

const ACTION_BUTTON =
  'inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-lg px-1 text-sm text-workspace-secondary hover:text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * Like and Save on a post (messages.md, Posts): each changes at once and goes back if the server refuses,
 * with the toast for a background action. The count shown is the one the server answers with.
 *
 * Like needs membership: `canLike` false, or the server saying the user is not a member, calls `onNeedJoin`
 * and changes nothing. Save is the user's private bookmark and works for anyone.
 *
 * Two quick taps send two requests whose answers may come back in either order: only the answer to the
 * latest tap on that post and mark is shown, since that is the one the server acted on last.
 */
export function usePostMarks(patch: (id: number, change: Partial<CommunityPost>) => void, onNeedJoin: (post: CommunityPost) => void) {
  const tStates = useTranslations('states');
  const showToast = useUIStore((s) => s.showToast);
  const latest = useRef(new Map<string, number>());
  return async (post: CommunityPost, mark: PostMark, canLike: boolean) => {
    if (mark === 'like' && !canLike) {
      onNeedJoin(post);
      return;
    }
    const field = mark === 'like' ? 'liked' : 'favorited';
    const was = post[field];
    const before = { [field]: was, like_count: post.like_count } as Partial<CommunityPost>;
    patch(post.id, {
      [field]: !was,
      ...(mark === 'like' ? { like_count: Math.max(0, post.like_count + (was ? -1 : 1)) } : {}),
    });
    const key = `${post.id}:${mark}`;
    const mine = (latest.current.get(key) ?? 0) + 1;
    latest.current.set(key, mine);
    const res = await setPostMark(post.id, mark, !was);
    if (latest.current.get(key) !== mine) return;
    if (res.success && res.data) {
      const state = res.data[mark];
      patch(post.id, { [field]: typeof state === 'boolean' ? state : !was, like_count: res.data.like_count });
      return;
    }
    patch(post.id, before);
    if (res.errorCode === COMMUNITY_CODE_NOT_MEMBER) onNeedJoin(post);
    else showToast(tStates('retry'), 'error');
  };
}

/**
 * The actions under a post: Like with its count, the comments with their count, Save. Each at least 44px.
 * Like and Save say whether they are on (pressed), not by colour alone. A post that others cannot see has none.
 */
export function PostActions({
  locale,
  post,
  onMark,
  commentsLink = true,
}: {
  locale: string;
  post: CommunityPost;
  onMark: (mark: PostMark) => void;
  /** In a list the comment count opens the post; on the post itself it is not a link. */
  commentsLink?: boolean;
}) {
  const t = useTranslations('messages');
  if (post.status !== 'visible') return null;
  const comments = (
    <>
      <MessageCircle className="h-4 w-4" aria-hidden />
      <span className="sr-only">{t('community.post.comments')}</span>
      <span data-testid="post-comment-count">{post.comment_count}</span>
    </>
  );
  return (
    <div className="mt-2 flex items-center gap-4" data-testid="post-actions">
      <button type="button" aria-pressed={post.liked} onClick={() => onMark('like')} data-testid="post-like" className={ACTION_BUTTON}>
        <Heart className={cn('h-4 w-4', post.liked && 'fill-current text-feedback-error')} aria-hidden />
        <span className="sr-only">{t('community.post.like')}</span>
        <span data-testid="post-like-count" className={cn(post.liked && 'font-semibold text-workspace-text')}>
          {post.like_count}
        </span>
      </button>
      {commentsLink ? (
        <Link href={postHref(locale, post.id)} onClick={() => markNavIntent()} data-testid="post-comments-link" className={ACTION_BUTTON}>
          {comments}
        </Link>
      ) : (
        <span className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm text-workspace-secondary">{comments}</span>
      )}
      <button type="button" aria-pressed={post.favorited} onClick={() => onMark('favorite')} data-testid="post-save" className={ACTION_BUTTON}>
        <Bookmark className={cn('h-4 w-4', post.favorited && 'fill-current text-workspace-text')} aria-hidden />
        <span className={cn(post.favorited && 'font-semibold text-workspace-text')}>{t('community.post.save')}</span>
      </button>
    </div>
  );
}
