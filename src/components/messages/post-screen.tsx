'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { MessageCircle, Send, X } from 'lucide-react';

import { CommunityNameSheet } from '@/components/messages/community-name-sheet';
import { ACTION, CommunityAvatar, EMPTY_LINE, MoreMenu, ReviewLine, Skeleton, authorName, type MenuItem } from '@/components/messages/community-parts';
import {
  AgeRequired,
  JoinToTakePart,
  MutedLine,
  WriteRefusalLine,
  writeBlock,
  writeRefusalOf,
  type WriteRefusal,
} from '@/components/messages/community-writing';
import { ImageViewer } from '@/components/messages/image-viewer';
import { PostActions, usePostMarks } from '@/components/messages/post-actions';
import { AuthorLine, KindLabels, PostAudio, PostPictures } from '@/components/messages/post-card';
import { ReportSheet } from '@/components/messages/report-sheet';
import { useJoinGroup } from '@/components/messages/use-join-group';
import { BackLink } from '@/components/navigation/back-link';
import { buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { POST_TEXT_MAX, createComment, deleteComment, deletePost, getGroup, getPost } from '@/lib/messages/api';
import { useCommunityStore } from '@/lib/messages/community-store';
import { formatFullTime } from '@/lib/messages/format';
import { groupHref, messagesHref } from '@/lib/messages/routes';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { CommunityComment, CommunityGroup, CommunityPostThread } from '@/types/messages';
import { SECTION_TITLE } from '@/components/messages/list-group';
import { EmptyLine } from '@/components/messages/empty-line';

/** Image and audio addresses stop working 15 minutes after the post was loaded; a minute is kept in hand. */
const MEDIA_FRESH_MS = 14 * 60 * 1000;

type Item = { type: 'post' | 'comment'; id: number };

/**
 * A post (KAZI-1603; messages.md, A post): the post in full, with pictures that open full screen or its
 * recording, its actions, and its comments, oldest first, every one at one level. A reply starts with whom
 * it answers; when the comment answered is one this user cannot see, it is shown as a plain comment.
 *
 * A member writes a comment in the field at the bottom, text only; anyone else sees "Join this group to
 * post, comment or like" with Join there. The More menus hold Report, or Delete on the user's own. A post
 * that is gone, or that this user may not see, says so with back.
 */
export function PostScreen({ locale, id }: { locale: string; id: number | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const showToast = useUIStore((s) => s.showToast);
  const profile = useCommunityStore((s) => s.profile);
  const [post, setPost] = useState<CommunityPostThread | null>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'gone' | 'error'>(id == null ? 'gone' : 'loading');
  /** The post's group: its name for the back link, and the user's place in it. A post carries only its id. */
  const [group, setGroup] = useState<CommunityGroup | null>(null);
  /** The group could not be read: the app does not know the user's place in it, and lets the server answer. */
  const [groupFailed, setGroupFailed] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<WriteRefusal | null>(null);
  const [naming, setNaming] = useState(false);
  const [reporting, setReporting] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const loadedAt = useRef(0);
  const mediaRetried = useRef(false);
  const seq = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const joining = useJoinGroup(locale, setGroup);
  const mark = usePostMarks(
    (_postId, change) => setPost((cur) => (cur ? { ...cur, ...change } : cur)),
    // The footer already says "Join this group to post, comment or like", with Join, to a user who is not a member.
    () => void readGroup()
  );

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
    if (!enabled || id == null) return;
    void read();
    // Whether the user may write decides what stands at the bottom.
    void useCommunityStore.getState().loadProfile();
  }, [enabled, id, read]);

  const groupId = post?.group_id ?? null;
  const readGroup = useCallback(async () => {
    if (groupId == null) return;
    const res = await getGroup(groupId);
    if (res.success && res.data) {
      setGroup(res.data);
      setGroupFailed(false);
    } else {
      setGroupFailed(true);
    }
  }, [groupId]);
  useEffect(() => {
    void readGroup();
  }, [readGroup]);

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

  const member = group ? group.membership === 'active' : groupFailed;
  // Until the group is known a like is sent, and the server says whether the user is a member.
  const canLike = group == null || member;
  const canSend = text.trim().length > 0 && !sending;
  const send = async () => {
    if (id == null || !text.trim() || sending) return;
    setSending(true);
    setRefusal(null);
    const res = await createComment(id, { text: text.trim(), ...(replyTo ? { reply_to: replyTo.id } : {}) });
    setSending(false);
    if (res.success) {
      setText('');
      setReplyTo(null);
      // The post is read again for the comment as the server holds it: whether others see it yet, and the count.
      await read();
      return;
    }
    // The comment answered is gone meanwhile: it is sent as a plain comment next time, and the list is read again.
    if (res.status === 404 && replyTo) {
      setReplyTo(null);
      setRefusal({ kind: 'other' });
      void read();
      return;
    }
    // The post itself is gone meanwhile: reading it again says so in its place.
    if (res.status === 404) {
      void read();
      return;
    }
    const why = writeRefusalOf(res);
    setRefusal(why);
    if (why.kind === 'name') setNaming(true);
    // Left or removed meanwhile: the field gives way to Join.
    if (why.kind === 'notMember') void readGroup();
  };

  const remove = async () => {
    const item = deleting;
    setDeleting(null);
    if (!item || !post) return;
    const res = item.type === 'post' ? await deletePost(item.id) : await deleteComment(item.id);
    // Already gone is not an error.
    if (!res.success && res.status !== 404) {
      showToast(tStates('retry'), 'error');
      return;
    }
    if (item.type === 'post') router.replace(groupHref(locale, post.group_id));
    else void read();
  };

  const reply = (comment: CommunityComment) => {
    setReplyTo(comment);
    field.current?.focus();
  };

  const menuFor = (item: Item, own: boolean, visible: boolean): MenuItem[] =>
    own
      ? [{ key: 'delete', label: t('community.deleteYes'), onSelect: () => setDeleting(item) }]
      : visible
        ? [{ key: 'report', label: t('community.report.title'), onSelect: () => setReporting(item) }]
        : [];

  const viewed = viewing ? post?.images.find((image) => image.id === viewing) ?? null : null;
  const back =
    groupId != null && group ? (
      <BackLink href={groupHref(locale, groupId)} label={group.name} />
    ) : (
      <BackLink href={messagesHref(locale)} label={tNav('messages')} />
    );
  const block = writeBlock(profile);
  const visible = post?.status === 'visible';

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="post-screen">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4">
          {back}
          {post ? <MoreMenu testId="post-more" items={menuFor({ type: 'post', id: post.id }, post.author.is_me, visible)} /> : null}
        </div>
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
                <PostActions locale={locale} post={post} onMark={(m) => void mark(post, m, canLike)} commentsLink={false} />
                <ReviewLine status={post.status} />
              </article>

              <section className="mt-6" aria-labelledby="post-comments" data-testid="post-comments">
                <h2 id="post-comments" className={cn('mb-2', SECTION_TITLE)}>
                  {t('community.post.comments')}
                </h2>
                {post.comments.length === 0 ? (
                  <EmptyLine icon={MessageCircle} testId="post-comments-none">
                    {t('community.comment.none')}
                  </EmptyLine>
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
                          {/* Only a comment others can see can be answered. */}
                          {visible && member && block == null && comment.status === 'visible' ? (
                            <button type="button" onClick={() => reply(comment)} className={ACTION} data-testid="post-comment-reply">
                              {t('community.comment.reply')}
                            </button>
                          ) : null}
                        </div>
                        <MoreMenu
                          testId="comment-more"
                          items={menuFor({ type: 'comment', id: comment.id }, comment.author.is_me, comment.status === 'visible')}
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* A post that others cannot see takes no comments. */}
      {post && visible ? (
        <footer className="shrink-0 border-t border-workspace-border" data-testid="post-footer">
          <div className="mx-auto w-full max-w-content px-4 py-3">
            {group == null && !groupFailed ? null : group && !member ? (
              <JoinToTakePart group={group} busy={joining.busy} removed={joining.removed} onJoin={() => void joining.join(group)} />
            ) : block === 'muted' ? (
              <MutedLine locale={locale} until={profile?.muted_until ?? null} />
            ) : block === 'age' ? (
              <AgeRequired locale={locale} />
            ) : (
              <form
                data-testid="comment-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <WriteRefusalLine locale={locale} refusal={refusal} />
                {replyTo ? (
                  <p className="mb-1 flex items-center gap-1 text-xs text-workspace-secondary" data-testid="comment-replying">
                    <span className="min-w-0 flex-1 truncate">{t('community.comment.replyTo', { name: authorName(t, replyTo.author) })}</span>
                    <button
                      type="button"
                      aria-label={t('community.comment.cancelReply')}
                      onClick={() => setReplyTo(null)}
                      data-testid="comment-cancel-reply"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-workspace-hover"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </p>
                ) : null}
                <div className="flex items-end gap-2">
                  <textarea
                    ref={field}
                    value={text}
                    onChange={(event) => setText(event.target.value.slice(0, POST_TEXT_MAX))}
                    maxLength={POST_TEXT_MAX}
                    rows={2}
                    aria-label={t('community.comment.placeholder')}
                    placeholder={t('community.comment.placeholder')}
                    data-testid="comment-text"
                    className="min-h-11 flex-1 rounded-lg border border-workspace-border bg-workspace-input p-2 text-base text-workspace-text placeholder:text-workspace-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label={t('feedback.form.send')}
                    data-testid="comment-send"
                    className={cn(buttonVariants({ size: 'icon' }), 'h-11 w-11 shrink-0')}
                  >
                    <Send className="h-5 w-5" aria-hidden />
                  </button>
                </div>
              </form>
            )}
          </div>
        </footer>
      ) : null}

      <ConfirmDialog
        open={deleting != null}
        title={t('community.deleteTitle')}
        description={t('community.deleteBody')}
        confirmLabel={t('community.deleteYes')}
        cancelLabel={t('community.deleteNo')}
        destructive
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
      <CommunityNameSheet open={naming} onClose={() => setNaming(false)} onSaved={() => void send()} />
      {joining.dialog}
      {viewed?.url ? <ImageViewer url={viewed.url} label={t('community.post.openImage')} onClose={() => setViewing(null)} testId="post-image" /> : null}
    </div>
  );
}
