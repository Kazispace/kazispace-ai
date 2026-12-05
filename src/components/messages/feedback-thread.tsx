'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ImageOff, Loader2, Send, X } from 'lucide-react';

import { feedbackCategoryName, isFeedbackWritable } from '@/components/messages/feedback-kind';
import { FeedbackStatusLabel } from '@/components/messages/feedback-status-label';
import { ScreenshotStrip } from '@/components/messages/screenshot-strip';
import { BackLink } from '@/components/navigation/back-link';
import { buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import {
  FEEDBACK_AUTO_CLOSE_DAYS,
  FEEDBACK_CODE_ATTACHMENT,
  FEEDBACK_CODE_CLOSED,
  FEEDBACK_SCREENSHOT_MAX_MB,
  FEEDBACK_TEXT_MAX,
  addFeedbackMessage,
  closeFeedback,
  deleteScreenshot,
  getFeedback,
} from '@/lib/messages/api';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { formatFullTime } from '@/lib/messages/format';
import { feedbackFormHref, messagesHref } from '@/lib/messages/routes';
import {
  screenshotIds,
  screenshotList,
  screenshotsUploading,
  type Screenshot,
} from '@/lib/messages/screenshots';
import { useMessagesStore } from '@/lib/messages/store';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { FeedbackAttachment, FeedbackThread as Thread } from '@/types/messages';

/** Image addresses stop working 15 minutes after the conversation was loaded; a minute is kept in hand. */
const IMAGE_FRESH_MS = 14 * 60 * 1000;

/**
 * A message the user sent that is not in the conversation as last read: the server has not answered for it
 * yet, refused it, or took it (`sent`) and the read that would show it has not succeeded yet.
 */
interface Pending {
  key: string;
  text: string;
  attachments: string[];
  state: 'sending' | 'failed' | 'sent';
}

const ACTION = 'inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline disabled:opacity-60';

/**
 * A conversation (KAZI-1603; messages.md, A conversation): one feedback, its messages oldest first, and a
 * reply area while it is not closed. Opening it is what marks it read. New replies arrive without a push: the
 * conversation is loaded when it is opened and when the app comes back to the foreground on this screen.
 *
 * The app shows the status the server last gave and never moves one itself. A status it does not know makes
 * the conversation read-only.
 */
export function FeedbackThread({ locale, id }: { locale: string; id: number | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const showToast = useUIStore((s) => s.showToast);
  const [thread, setThread] = useState<Thread | null>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState('');
  const [shotItems, setShotItems] = useState<readonly Screenshot[]>([]);
  const [refused, setRefused] = useState<'attachment' | 'closed' | null>(null);
  /** What the user had written when the server said the feedback was closed: offered to the new-feedback form. */
  const [unsent, setUnsent] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const loadedAt = useRef(0);
  const imageRetried = useRef(false);
  const seq = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const shotsRef = useRef<readonly Screenshot[]>([]);
  shotsRef.current = shotItems;
  const shots = useMemo(
    () =>
      screenshotList(
        () => shotsRef.current,
        (update) => {
          shotsRef.current = update(shotsRef.current);
          setShotItems(shotsRef.current);
        }
      ),
    []
  );

  const gone = useCallback(() => router.replace(messagesHref(locale)), [locale, router]);

  const read = useCallback(
    async (opts: { fromImage?: boolean } = {}): Promise<boolean> => {
      if (id == null) return false;
      const mine = ++seq.current;
      const res = await getFeedback(id);
      if (mine !== seq.current) return false;
      if (res.success && res.data) {
        loadedAt.current = Date.now();
        if (!opts.fromImage) imageRetried.current = false;
        setThread(res.data);
        setLoad('ready');
        // What the server took is in this read: it no longer needs its stand-in.
        setPending((cur) => cur.filter((p) => p.state !== 'sent'));
        // Asking for it marked it read: the row and the counts follow.
        useFeedbackStore.getState().putTicket({ ...ticketOf(res.data), unread: false });
        void useMessagesStore.getState().refreshSummary();
        return true;
      }
      // Not this user's, removed, or Messages switched off: there is no such conversation.
      if (res.status === 404) gone();
      else setLoad((cur) => (cur === 'ready' ? cur : 'error'));
      return false;
    },
    [gone, id]
  );

  const enabled = ready && authenticated;
  useEffect(() => {
    if (id == null) {
      gone();
      return;
    }
    if (!enabled) return;
    void read();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void read();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [enabled, gone, id, read]);

  // The screen opens scrolled to the newest, and follows a message just sent.
  const count = (thread?.messages.length ?? 0) + pending.length;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView?.({ block: 'end' });
  }, [count]);

  // Screenshots picked for a reply that was never sent are deleted when the screen is left.
  useEffect(() => () => shots.discard(), [shots]);

  const post = async (message: Pending) => {
    if (id == null) return;
    const res = await addFeedbackMessage(id, { text: message.text, attachments: message.attachments });
    if (res.success) {
      if (res.data) useFeedbackStore.getState().putTicket(res.data);
      // The conversation is read again for the message as the server holds it, and its new status. Until a
      // read succeeds the message stays on screen as sent, so that it is never in neither list.
      setPending((cur) => cur.map((p) => (p.key === message.key ? { ...p, state: 'sent' } : p)));
      void read();
      return;
    }
    if (res.errorCode === FEEDBACK_CODE_CLOSED) {
      setPending((cur) => cur.filter((p) => p.key !== message.key));
      // The server refused the message, so its screenshots were certainly not sent: they are deleted.
      for (const fileId of message.attachments) void deleteScreenshot(fileId);
      setUnsent(message.text);
      setRefused('closed');
      void read();
      return;
    }
    if (res.errorCode === FEEDBACK_CODE_ATTACHMENT) setRefused('attachment');
    setPending((cur) => cur.map((p) => (p.key === message.key ? { ...p, state: 'failed' } : p)));
  };

  const canSend = text.trim().length > 0 && !screenshotsUploading(shotItems);
  const send = () => {
    if (!canSend) return;
    const message: Pending = {
      key: `pending-${Date.now()}-${pending.length}`,
      text: text.trim(),
      attachments: screenshotIds(shotItems),
      state: 'sending',
    };
    setRefused(null);
    setPending((cur) => [...cur, message]);
    setText('');
    // They belong to the message now: the list is emptied without deleting them.
    shots.sent();
    void post(message);
  };
  const retry = (message: Pending) => {
    setRefused(null);
    setPending((cur) => cur.map((p) => (p.key === message.key ? { ...p, state: 'sending' } : p)));
    void post({ ...message, state: 'sending' });
  };

  const close = async () => {
    if (id == null) return;
    setConfirmClose(false);
    setClosing(true);
    const res = await closeFeedback(id);
    setClosing(false);
    if (res.success && res.data) {
      const ticket = res.data;
      setThread((cur) => (cur ? { ...cur, ...ticket } : cur));
      useFeedbackStore.getState().putTicket(ticket);
      void useMessagesStore.getState().refreshSummary();
    } else {
      showToast(tStates('retry'), 'error');
    }
  };

  /** A tap on a thumbnail: addresses from an older load are replaced before the image is shown. */
  const openImage = async (attachmentId: string) => {
    if (Date.now() - loadedAt.current > IMAGE_FRESH_MS) await read();
    setViewing(attachmentId);
  };
  /** An image that fails to load makes the conversation load once more, for new addresses. */
  const onImageError = () => {
    if (imageRetried.current) return;
    imageRetried.current = true;
    void read({ fromImage: true });
  };

  const writable = thread != null && isFeedbackWritable(thread.status);
  const closed = thread?.status === 'closed';
  const viewed = viewing ? findAttachment(thread, viewing) : null;
  const newFeedbackHref = feedbackFormHref(locale, thread?.category ?? null);
  const startNew = () => {
    markNavIntent();
    // The text the server refused goes with the user to the new-feedback form, after anything already being
    // written there. Where the two do not fit in one feedback, the form keeps what it had.
    if (!unsent) return;
    const held = useFeedbackStore.getState().form.text;
    const carried = held.trim() ? `${held.trimEnd()}\n\n${unsent}` : unsent;
    if (carried.length <= FEEDBACK_TEXT_MAX) useFeedbackStore.getState().setForm({ text: carried });
    setUnsent('');
  };

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="feedback-thread" data-status={thread?.status}>
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4">
          <BackLink href={messagesHref(locale)} label={tNav('messages')} />
          {writable ? (
            <button type="button" onClick={() => setConfirmClose(true)} disabled={closing} className={ACTION} data-testid="feedback-close">
              {t('feedback.thread.close')}
            </button>
          ) : null}
        </div>
        {thread ? (
          <div className="mx-auto flex w-full max-w-content items-center gap-2 px-4 pb-3">
            <h1 className="min-w-0 truncate text-xl font-semibold text-workspace-text">{feedbackCategoryName(t, thread.category)}</h1>
            <FeedbackStatusLabel status={thread.status} />
          </div>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {load === 'error' && !thread ? (
            <button type="button" onClick={() => void read()} className={ACTION} data-testid="feedback-thread-error">
              {tStates('retry')}
            </button>
          ) : !thread ? (
            <div aria-busy="true" data-testid="feedback-thread-loading" className="space-y-3">
              <div className="h-16 w-2/3 animate-pulse rounded-xl bg-workspace-hover" />
              <div className="ml-auto h-16 w-2/3 animate-pulse rounded-xl bg-workspace-hover" />
            </div>
          ) : (
            <ol className="space-y-4">
              {thread.messages.map((message) => {
                const mine = message.sender === 'user';
                return (
                  <li key={message.id} data-testid="feedback-message" data-sender={mine ? 'user' : 'staff'} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
                    {/* Who sent it is said in words, first: the two sides are not told apart by side and colour alone. */}
                    <span className="mb-1 text-xs font-medium text-workspace-secondary">
                      {mine ? t('feedback.thread.me') : t('feedback.thread.staff')}
                    </span>
                    <div className={cn('max-w-[85%] rounded-2xl px-4 py-2', mine ? 'border border-user-bubble-border bg-user-bubble' : 'bg-clinic-bubble')}>
                      <p className="whitespace-pre-wrap break-words text-base text-workspace-text">{message.text}</p>
                      {message.attachments.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {message.attachments.map((attachment) => (
                            <Thumbnail key={attachment.id} attachment={attachment} onOpen={openImage} onError={onImageError} />
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <time dateTime={message.created_at} className="mt-1 text-xs text-workspace-secondary">
                      {formatFullTime(message.created_at, locale)}
                    </time>
                  </li>
                );
              })}
              {pending.map((message) => (
                <li key={message.key} data-testid="feedback-message-pending" data-state={message.state} className="flex flex-col items-end">
                  <span className="mb-1 text-xs font-medium text-workspace-secondary">{t('feedback.thread.me')}</span>
                  <div className="max-w-[85%] rounded-2xl border border-user-bubble-border bg-user-bubble px-4 py-2 opacity-70">
                    <p className="whitespace-pre-wrap break-words text-base text-workspace-text">{message.text}</p>
                  </div>
                  {message.state === 'sent' ? null : message.state === 'sending' ? (
                    <Loader2 className="mt-1 h-4 w-4 animate-spin text-workspace-muted" aria-hidden />
                  ) : (
                    <span className="mt-1 flex items-center gap-3 text-xs text-feedback-error">
                      {tStates('notSent')}
                      <button type="button" onClick={() => retry(message)} className="font-medium text-primary hover:underline" data-testid="feedback-message-retry">
                        {tStates('retry')}
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          <div ref={end} />
        </div>
      </div>

      {thread ? (
        <footer className="shrink-0 border-t border-workspace-border">
          <div className="mx-auto w-full max-w-content px-4 py-3">
            {refused ? (
              <p role="alert" data-testid="feedback-thread-refusal" data-refusal={refused} className="mb-2 text-sm text-feedback-error">
                {refused === 'closed' ? t('feedback.error.closed') : t('feedback.error.attachment', { size: FEEDBACK_SCREENSHOT_MAX_MB })}
              </p>
            ) : null}
            {writable ? (
              <form
                data-testid="feedback-reply"
                onSubmit={(event) => {
                  event.preventDefault();
                  send();
                }}
              >
                {thread.status === 'replied' ? (
                  <p className="mb-2 text-xs text-workspace-secondary" data-testid="feedback-auto-close">
                    {t('feedback.thread.autoClose', { days: FEEDBACK_AUTO_CLOSE_DAYS })}
                  </p>
                ) : null}
                <div className="flex items-end gap-2">
                  <textarea
                    value={text}
                    onChange={(event) => setText(event.target.value.slice(0, FEEDBACK_TEXT_MAX))}
                    maxLength={FEEDBACK_TEXT_MAX}
                    rows={2}
                    aria-label={t('feedback.thread.replyPlaceholder')}
                    placeholder={t('feedback.thread.replyPlaceholder')}
                    data-testid="feedback-reply-text"
                    className="min-h-11 flex-1 rounded-lg border border-workspace-border bg-workspace-input p-2 text-base text-workspace-text placeholder:text-workspace-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label={t('feedback.form.send')}
                    data-testid="feedback-reply-send"
                    className={cn(buttonVariants({ size: 'icon' }), 'h-11 w-11 shrink-0')}
                  >
                    <Send className="h-5 w-5" aria-hidden />
                  </button>
                </div>
                <div className="mt-2">
                  <ScreenshotStrip shots={shotItems} list={shots} onRefused={() => setRefused('attachment')} />
                </div>
              </form>
            ) : closed ? (
              <div data-testid="feedback-closed">
                <p className="text-sm text-workspace-secondary">{t('feedback.thread.closed')}</p>
                <Link
                  href={newFeedbackHref}
                  onClick={startNew}
                  data-testid="feedback-closed-new"
                  className={cn(buttonVariants({ variant: 'outline' }), 'mt-2 min-h-11')}
                >
                  {t('feedback.new')}
                </Link>
              </div>
            ) : null}
          </div>
        </footer>
      ) : null}

      <ConfirmDialog
        open={confirmClose}
        title={t('feedback.thread.closeTitle')}
        description={t('feedback.thread.closeBody')}
        confirmLabel={t('feedback.thread.closeYes')}
        cancelLabel={t('feedback.thread.closeNo')}
        onConfirm={() => void close()}
        onCancel={() => setConfirmClose(false)}
      />
      {viewed?.url ? <ImageViewer url={viewed.url} label={t('feedback.thread.openImage')} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

function ticketOf(thread: Thread) {
  const { messages: _messages, ...ticket } = thread;
  return ticket;
}

function findAttachment(thread: Thread | null, id: string): FeedbackAttachment | null {
  for (const message of thread?.messages ?? []) {
    const found = message.attachments.find((a) => a.id === id);
    if (found) return found;
  }
  return null;
}

/** A screenshot under a message. One the server no longer has is a placeholder that says so. */
function Thumbnail({
  attachment,
  onOpen,
  onError,
}: {
  attachment: FeedbackAttachment;
  onOpen: (id: string) => void;
  onError: () => void;
}) {
  const t = useTranslations('messages');
  if (!attachment.url) {
    return (
      <span
        data-testid="feedback-image-gone"
        className="flex h-16 w-28 flex-col items-center justify-center gap-1 rounded-lg border border-workspace-border px-1 text-center text-[11px] leading-tight text-workspace-secondary"
      >
        <ImageOff className="h-4 w-4" aria-hidden />
        {t('feedback.thread.imageGone')}
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-label={t('feedback.thread.openImage')}
      onClick={() => onOpen(attachment.id)}
      data-testid="feedback-image"
      className="h-16 w-16 overflow-hidden rounded-lg border border-workspace-border focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address, not an asset */}
      <img src={attachment.url} alt="" onError={onError} className="h-full w-full object-cover" />
    </button>
  );
}

/** A screenshot, full screen. Escape, the close button, or a tap outside the image closes it. */
function ImageViewer({ url, label, onClose }: { url: string; label: string; onClose: () => void }) {
  // The app's existing word for closing an overlay.
  const tPaywall = useTranslations('paywall');
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid="feedback-image-viewer"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <button
        ref={button}
        type="button"
        onClick={onClose}
        aria-label={tPaywall('close')}
        data-testid="feedback-image-close"
        className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address, not an asset */}
      <img src={url} alt="" onClick={(event) => event.stopPropagation()} className="max-h-full max-w-full object-contain" />
    </div>
  );
}
