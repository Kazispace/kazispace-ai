'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ACTION, CommunityAvatar, EMPTY_LINE, ReviewLine, Skeleton, authorName } from '@/components/messages/community-parts';
import { ImageViewer } from '@/components/messages/image-viewer';
import { AuthorLine, KindLabels, PostAudio, PostCounts, PostPictures } from '@/components/messages/post-card';
import { BackLink } from '@/components/navigation/back-link';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { getGroup, getPost } from '@/lib/messages/api';
import { formatFullTime } from '@/lib/messages/format';
import { groupHref, messagesHref } from '@/lib/messages/routes';
import type { CommunityPostThread } from '@/types/messages';

/** Image and audio addresses stop working 15 minutes after the post was loaded; a minute is kept in hand. */
const MEDIA_FRESH_MS = 14 * 60 * 1000;

/**
 * A post (KAZI-1603; messages.md, A post): the post in full, with pictures that open full screen or its
 * recording, and its comments, oldest first, every one at one level. A reply starts with whom it answers;
 * when the comment answered is one this user cannot see, it is shown as a plain comment.
 *
 * This part reads: writing a comment, liking, saving, reporting and deleting come with the writing screens.
 * A post that is gone, or that this user may not see, says so with back.
 */
export function PostScreen({ locale, id }: { locale: string; id: number | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const [post, setPost] = useState<CommunityPostThread | null>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'gone' | 'error'>(id == null ? 'gone' : 'loading');
  /** The name of the post's group, for the back link. A post carries only its group's id. */
  const [groupName, setGroupName] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const loadedAt = useRef(0);
  const mediaRetried = useRef(false);
  const seq = useRef(0);

  const read = useCallback(
    async (opts: { fromMedia?: boolean } = {}) => {
      if (id == null) return;
      const mine = ++seq.current;
      const res = await getPost(id);
      if (mine !== seq.current) return;
      if (res.success && res.data) {
        loadedAt.current = Date.now();
        if (!opts.fromMedia) mediaRetried.current = false;
        setPost(res.data);
        setLoad('ready');
      } else if (res.status === 404) {
        setPost(null);
        setLoad('gone');
      } else {
        setLoad((cur) => (cur === 'ready' ? cur : 'error'));
      }
    },
    [id]
  );

  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled && id != null) void read();
  }, [enabled, id, read]);

  const groupId = post?.group_id ?? null;
  useEffect(() => {
    if (groupId == null) return;
    let live = true;
    void getGroup(groupId).then((res) => {
      if (live && res.success && res.data) setGroupName(res.data.name);
    });
    return () => {
      live = false;
    };
  }, [groupId]);

  /** A tap on a thumbnail: addresses from an older load are replaced before the picture is shown. */
  const openImage = async (imageId: string) => {
    if (Date.now() - loadedAt.current > MEDIA_FRESH_MS) await read();
    setViewing(imageId);
  };
  /** A picture or recording that fails to load makes the post load once more, for new addresses. */
  const onMediaError = () => {
    if (mediaRetried.current) return;
    mediaRetried.current = true;
    void read({ fromMedia: true });
  };

  const viewed = viewing ? post?.images.find((image) => image.id === viewing) ?? null : null;
  const back =
    groupId != null && groupName ? (
      <BackLink href={groupHref(locale, groupId)} label={groupName} />
    ) : (
      <BackLink href={messagesHref(locale)} label={tNav('messages')} />
    );

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="post-screen">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto w-full max-w-content px-4">{back}</div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {load === 'gone' ? (
            <p className={EMPTY_LINE} data-testid="post-gone">
              {t('community.post.gone')}
            </p>
          ) : load === 'error' && !post ? (
            <button type="button" onClick={() => void read()} className={ACTION} data-testid="post-error">
              {tStates('retry')}
            </button>
          ) : !post ? (
            <Skeleton testId="post-loading" />
          ) : (
            <>
              <article data-testid="post" data-status={post.status}>
                <AuthorLine author={post.author} at={post.created_at} locale={locale} />
                <KindLabels post={post} />
                <p className="mt-2 whitespace-pre-wrap break-words text-base text-workspace-text" data-testid="post-text">
                  {post.text}
                </p>
                <PostPictures images={post.images} onOpen={(imageId) => void openImage(imageId)} onError={onMediaError} />
                <PostAudio audio={post.audio} onError={onMediaError} />
                <PostCounts post={post} />
                <ReviewLine status={post.status} />
              </article>

              <section className="mt-6" aria-labelledby="post-comments" data-testid="post-comments">
                <h2 id="post-comments" className="mb-2 text-sm font-semibold text-workspace-text">
                  {t('community.post.comments')}
                </h2>
                {post.comments.length === 0 ? (
                  <p className={EMPTY_LINE} data-testid="post-comments-none">
                    {t('community.comment.none')}
                  </p>
                ) : (
                  <ol className="space-y-4">
                    {post.comments.map((comment) => (
                      <li key={comment.id} data-testid="post-comment" data-status={comment.status} className="flex gap-2">
                        <CommunityAvatar author={comment.author} />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-sm font-medium text-workspace-text" data-testid="community-author">
                              {authorName(t, comment.author)}
                            </span>
                            <time dateTime={comment.created_at} className="text-xs text-workspace-secondary">
                              {formatFullTime(comment.created_at, locale)}
                            </time>
                          </p>
                          {comment.reply_to ? (
                            <p className="text-xs text-workspace-secondary" data-testid="post-comment-reply-to">
                              {t('community.comment.replyTo', { name: comment.reply_to.nickname || t('community.deletedAccount') })}
                            </p>
                          ) : null}
                          <p className="whitespace-pre-wrap break-words text-base text-workspace-text">{comment.text}</p>
                          <ReviewLine status={comment.status} />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </div>
      {viewed?.url ? <ImageViewer url={viewed.url} label={t('community.post.openImage')} onClose={() => setViewing(null)} testId="post-image" /> : null}
    </div>
  );
}
