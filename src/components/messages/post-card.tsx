'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Heart, ImageOff, MessageCircle } from 'lucide-react';

import { CommunityAvatar, ReviewLine, authorName, postKindName } from '@/components/messages/community-parts';
import { formatRowTime } from '@/lib/messages/format';
import { postHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { cn } from '@/lib/utils';
import type { CommunityAuthor, CommunityPost, FeedbackAttachment } from '@/types/messages';

/** Who wrote it and when: avatar, community name, time. No phone number, real name or age, anywhere. */
export function AuthorLine({ author, at, locale }: { author: CommunityAuthor; at: string; locale: string }) {
  const t = useTranslations('messages');
  return (
    <span className="flex items-center gap-2">
      <CommunityAvatar author={author} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-workspace-text" data-testid="community-author">
          {authorName(t, author)}
        </span>
        <time dateTime={at} className="block text-xs text-workspace-secondary">
          {formatRowTime(at, locale)}
        </time>
      </span>
    </span>
  );
}

/** The kind's name as a small label, and Popular beside it when the server says the post is popular. */
export function KindLabels({ post }: { post: CommunityPost }) {
  const t = useTranslations('messages');
  return (
    <span className="mt-2 flex flex-wrap items-center gap-2">
      <span className="rounded-full border border-workspace-border px-2 py-0.5 text-xs text-workspace-secondary" data-testid="post-kind">
        {postKindName(t, post.kind)}
      </span>
      {post.hot ? (
        <span className="rounded-full border border-primary px-2 py-0.5 text-xs font-medium text-primary" data-testid="post-popular">
          {t('community.post.popular')}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A post's pictures. In a list they are part of the row that opens the post; in the post each opens full
 * screen (`onOpen`). One the server no longer has is a placeholder that says so.
 */
export function PostPictures({
  images,
  onOpen,
  onError,
}: {
  images: FeedbackAttachment[];
  onOpen?: (id: string) => void;
  onError?: () => void;
}) {
  const t = useTranslations('messages');
  if (images.length === 0) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-2">
      {images.map((image) =>
        !image.url ? (
          <span
            key={image.id}
            data-testid="post-image-gone"
            className="flex h-20 w-28 flex-col items-center justify-center gap-1 rounded-lg border border-workspace-border px-1 text-center text-[11px] leading-tight text-workspace-secondary"
          >
            <ImageOff className="h-4 w-4" aria-hidden />
            {t('feedback.thread.imageGone')}
          </span>
        ) : onOpen ? (
          <button
            key={image.id}
            type="button"
            aria-label={t('community.post.openImage')}
            onClick={() => onOpen(image.id)}
            data-testid="post-image"
            className="h-20 w-20 overflow-hidden rounded-lg border border-workspace-border focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address, not an asset */}
            <img src={image.url} alt="" onError={onError} className="h-full w-full object-cover" />
          </button>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address, not an asset
          <img key={image.id} src={image.url} alt="" onError={onError} data-testid="post-image" className="h-20 w-20 rounded-lg border border-workspace-border object-cover" />
        )
      )}
    </span>
  );
}

/** A post's recording: the browser's own player (play, pause, position). */
export function PostAudio({ audio, onError }: { audio: FeedbackAttachment | null; onError?: () => void }) {
  if (!audio?.url) return null;
  return <audio controls preload="none" src={audio.url} onError={onError} data-testid="post-audio" className="mt-2 h-11 w-full max-w-sm" />;
}

/**
 * The counts under a post. This part of KAZI-1603 shows them and does not act on them: liking, commenting
 * and saving come with the writing screens. A post that others cannot see has none.
 */
export function PostCounts({ post }: { post: CommunityPost }) {
  const t = useTranslations('messages');
  if (post.status !== 'visible') return null;
  return (
    <span className="mt-2 flex items-center gap-5 text-sm text-workspace-secondary" data-testid="post-counts">
      <span className="inline-flex min-h-11 items-center gap-1.5">
        <Heart className={cn('h-4 w-4', post.liked && 'fill-current text-feedback-error')} aria-hidden />
        <span className="sr-only">{t('community.post.like')}</span>
        <span data-testid="post-like-count">{post.like_count}</span>
      </span>
      <span className="inline-flex min-h-11 items-center gap-1.5">
        <MessageCircle className="h-4 w-4" aria-hidden />
        <span className="sr-only">{t('community.post.comments')}</span>
        <span data-testid="post-comment-count">{post.comment_count}</span>
      </span>
    </span>
  );
}

/**
 * A post in a group's list (messages.md, Posts): author, kind, up to six lines of text, its pictures or its
 * recording, its counts, and the review line on the user's own post that others cannot see. A tap opens it.
 *
 * A recording's address is first used when the user presses play, which can be after it has expired:
 * `onMediaError` lets the list read itself again for new addresses.
 */
export function PostCard({ locale, post, onMediaError }: { locale: string; post: CommunityPost; onMediaError?: () => void }) {
  return (
    <article data-testid="post-card" data-status={post.status} className="py-4">
      <Link
        href={postHref(locale, post.id)}
        onClick={() => markNavIntent()}
        data-testid="post-open"
        className="block rounded-lg hover:bg-workspace-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <AuthorLine author={post.author} at={post.created_at} locale={locale} />
        <KindLabels post={post} />
        <span className="mt-2 line-clamp-6 block whitespace-pre-wrap break-words text-base text-workspace-text">{post.text}</span>
        <PostPictures images={post.images} />
      </Link>
      <PostAudio audio={post.audio} onError={onMediaError} />
      <PostCounts post={post} />
      <ReviewLine status={post.status} />
    </article>
  );
}
