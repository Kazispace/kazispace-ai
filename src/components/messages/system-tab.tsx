'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Inbox, Loader2, MoreHorizontal } from 'lucide-react';

import { useBrandText } from '@/components/site-brand';
import { systemKindIcon, systemKindOf } from '@/components/messages/system-kind';
import { UnreadDot } from '@/components/messages/unread-dot';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { formatRowTime } from '@/lib/messages/format';
import { systemMessageDestination, systemMessageHref } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { SystemMessage } from '@/types/messages';
import { LIST_GROUP, ROW_EDGES } from '@/components/messages/list-group';
import { EmptyLine } from '@/components/messages/empty-line';

const ACTION = 'inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline disabled:opacity-60';

/**
 * The System tab (KAZI-1603; messages.md, Tabs: System and System in full): one list, newest first, 20 rows
 * at a time. Mark all as read while a row is unread; Clear all while a row can be deleted.
 */
export function SystemTab({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const system = useMessagesStore((s) => s.system);
  const unreadCount = useMessagesStore((s) => s.summary?.system.unread ?? 0);
  const loadSystem = useMessagesStore((s) => s.loadSystem);
  const loadMoreSystem = useMessagesStore((s) => s.loadMoreSystem);
  const markAllSystemRead = useMessagesStore((s) => s.markAllSystemRead);
  const clearSystem = useMessagesStore((s) => s.clearSystem);
  const showToast = useUIStore((s) => s.showToast);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const enabled = ready && authenticated;
  // Read again each time Messages is opened, so a message deleted elsewhere or no longer kept goes then.
  useEffect(() => {
    if (enabled) void loadSystem();
  }, [enabled, loadSystem]);

  // The next 20 when the user reaches the end of the list. After a failure the user asks again (Try again).
  const canLoadMore = system.load === 'ready' && system.next != null && system.more === 'idle';
  useEffect(() => {
    const el = sentinel.current;
    if (!canLoadMore || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMoreSystem();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [canLoadMore, loadMoreSystem, system.items.length]);

  const markAll = async () => {
    if (!(await markAllSystemRead())) showToast(tStates('retry'), 'error');
  };
  const clear = async () => {
    setConfirmClear(false);
    setBusy(true);
    if (!(await clearSystem())) showToast(tStates('retry'), 'error');
    setBusy(false);
  };

  if (!enabled || system.load === 'idle' || system.load === 'loading') {
    return (
      <div aria-busy="true" data-testid="messages-system-loading" className="space-y-3">
        <div className="h-16 animate-pulse rounded-xl bg-workspace-hover" />
        <div className="h-16 animate-pulse rounded-xl bg-workspace-hover" />
        <div className="h-16 animate-pulse rounded-xl bg-workspace-hover" />
      </div>
    );
  }
  if (system.load === 'error') {
    return (
      <div className="flex items-center gap-3 text-sm text-workspace-secondary" data-testid="messages-system-error">
        <button type="button" onClick={() => void loadSystem()} className={ACTION}>
          {tStates('retry')}
        </button>
      </div>
    );
  }
  if (system.items.length === 0) {
    return (
      <EmptyLine icon={Inbox} testId="messages-system-empty">
        {t('system.empty')}
      </EmptyLine>
    );
  }

  const anyUnread = unreadCount > 0 || system.items.some((m) => !m.read);
  const anyDeletable = system.items.some((m) => m.deletable);
  return (
    <div data-testid="messages-system-list">
      {anyUnread || anyDeletable ? (
        <div className="mb-1 flex items-center justify-end gap-4">
          {anyUnread ? (
            <button type="button" onClick={() => void markAll()} className={ACTION} data-testid="messages-system-mark-all">
              {t('markAllRead')}
            </button>
          ) : null}
          {anyDeletable ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={busy}
              className={ACTION}
              data-testid="messages-system-clear"
            >
              {t('system.clear')}
            </button>
          ) : null}
        </div>
      ) : null}
      <ul className={LIST_GROUP}>
        {system.items.map((message) => (
          <li key={message.id}>
            <SystemRow locale={locale} message={message} />
          </li>
        ))}
      </ul>
      {system.next != null ? (
        <div ref={sentinel} className="flex min-h-11 items-center justify-center" data-testid="messages-system-more">
          {system.more === 'error' ? (
            <button type="button" onClick={() => void loadMoreSystem()} className={ACTION} data-testid="messages-system-more-retry">
              {tStates('retry')}
            </button>
          ) : system.more === 'loading' ? (
            <Loader2 className="h-4 w-4 animate-spin text-workspace-muted" aria-hidden />
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmClear}
        title={t('system.clearTitle')}
        description={t('system.clearBody')}
        confirmLabel={t('system.clearYes')}
        cancelLabel={t('system.clearNo')}
        destructive
        onConfirm={() => void clear()}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}

/**
 * A row: one control that opens it, and its More button as a second one (Accessibility). A tap marks it read
 * at once and opens the screen its destination names, or the message itself when it has none.
 */
function SystemRow({ locale, message }: { locale: string; message: SystemMessage }) {
  const t = useTranslations('messages');
  const brandText = useBrandText(locale);
  const markSystemRead = useMessagesStore((s) => s.markSystemRead);
  const kind = systemKindOf(message.category);
  const Icon = systemKindIcon(message.category);
  const href = systemMessageDestination(locale, message.link) ?? systemMessageHref(locale, message.id);
  const time = formatRowTime(message.created_at, locale);
  return (
    <div className={cn('flex items-start gap-1 pr-1 hover:bg-workspace-hover', ROW_EDGES)} data-testid="messages-system-row" data-read={message.read}>
      <Link
        href={href}
        onClick={() => {
          markNavIntent();
          markSystemRead(message.id);
        }}
        className="flex min-h-14 min-w-0 flex-1 items-start gap-3 py-3 pl-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <Icon
          role="img"
          aria-label={t(`system.kind.${kind}`)}
          className={cn('mt-0.5 h-6 w-6 shrink-0', kind === 'security' ? 'text-feedback-error' : 'text-workspace-secondary')}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {message.read ? null : (
              <>
                <UnreadDot testId="messages-system-row-dot" />
                <span className="sr-only">{t('unread')}</span>
              </>
            )}
            <span className={cn('min-w-0 flex-1 truncate text-base text-workspace-text', !message.read && 'font-semibold')}>
              {brandText(message.title)}
            </span>
            <time dateTime={message.created_at} className="shrink-0 text-xs text-workspace-secondary">
              {time}
            </time>
          </span>
          {message.body ? (
            <span className="mt-0.5 line-clamp-2 block text-xs text-workspace-secondary">{message.body}</span>
          ) : null}
        </span>
      </Link>
      {/* An app never offers a delete the server would refuse: no More on a row that cannot be deleted. */}
      {message.deletable ? <RowMore id={message.id} /> : <span className="w-11 shrink-0" aria-hidden />}
    </div>
  );
}

/** The row's More menu. Its one action is Delete: the row goes at once, with no dialog. */
function RowMore({ id }: { id: number }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const deleteSystem = useMessagesStore((s) => s.deleteSystem);
  const showToast = useUIStore((s) => s.showToast);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const item = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    item.current?.focus();
    const onDown = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const remove = async () => {
    setOpen(false);
    if (!(await deleteSystem(id))) showToast(tStates('retry'), 'error');
  };

  return (
    <div ref={wrap} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-label={t('system.more')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid="messages-system-row-more"
        className="mt-1.5 flex h-11 w-11 items-center justify-center rounded-lg text-workspace-muted hover:bg-workspace-border/60 hover:text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-11 z-10 min-w-32 rounded-lg border border-workspace-border bg-workspace-panel py-1 shadow-lg"
        >
          <button
            ref={item}
            type="button"
            role="menuitem"
            onClick={() => void remove()}
            data-testid="messages-system-row-delete"
            className="flex min-h-11 w-full items-center px-4 text-left text-sm text-workspace-text hover:bg-workspace-hover focus:outline-none focus-visible:bg-workspace-hover"
          >
            {t('system.delete')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
