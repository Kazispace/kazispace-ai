'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Bell, Loader2 } from 'lucide-react';

import { ACTION, Skeleton, useEndOfList } from '@/components/messages/community-parts';
import { UnreadDot } from '@/components/messages/unread-dot';
import { BackLink } from '@/components/navigation/back-link';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useCommunityStore } from '@/lib/messages/community-store';
import { formatRowTime } from '@/lib/messages/format';
import { communityReminderDestination, messagesHref } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { CommunityReminder } from '@/types/messages';
import { LIST_GROUP, LIST_ROW, STATIC_ROW } from '@/components/messages/list-group';
import { EmptyLine } from '@/components/messages/empty-line';

/**
 * A reminder's row (messages.md, Replies and notices): its title, its text on one line, when it arrived, and
 * a dot while unread. A tap opens the post or the group it is about; one with no destination is not a control.
 * The row keeps its dot when opened: the server marks reminders read all together, so Mark all as read is
 * what clears them.
 */
export function ReminderRows({ locale, items }: { locale: string; items: CommunityReminder[] }) {
  const t = useTranslations('messages');
  return (
    <ul className={LIST_GROUP}>
      {items.map((item) => {
        const href = communityReminderDestination(locale, item.link);
        const inner = (
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              {item.read ? null : (
                <>
                  <UnreadDot testId="community-reminder-dot" />
                  <span className="sr-only">{t('unread')}</span>
                </>
              )}
              <span className={cn('min-w-0 flex-1 truncate text-base text-workspace-text', !item.read && 'font-semibold')}>{item.title}</span>
              <time dateTime={item.created_at} className="shrink-0 text-xs text-workspace-secondary">
                {formatRowTime(item.created_at, locale)}
              </time>
            </span>
            {item.body ? <span className="mt-0.5 block truncate text-xs text-workspace-secondary">{item.body}</span> : null}
          </span>
        );
        return (
          <li key={item.id} data-testid="community-reminder" data-read={item.read}>
            {href ? (
              <Link
                href={href}
                onClick={() => markNavIntent()}
                className={cn(LIST_ROW, 'items-start')}
              >
                {inner}
              </Link>
            ) : (
              <div className={cn(STATIC_ROW, 'items-start')}>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Mark all as read, while any row is unread. */
export function MarkAllReminders() {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const anyUnread = useCommunityStore((s) => s.reminders.items.some((m) => !m.read));
  const showToast = useUIStore((s) => s.showToast);
  if (!anyUnread) return null;
  const markAll = async () => {
    if (!(await useCommunityStore.getState().markAllRead())) showToast(tStates('retry'), 'error');
  };
  return (
    <button type="button" onClick={() => void markAll()} className={ACTION} data-testid="community-reminders-mark-all">
      {t('markAllRead')}
    </button>
  );
}

/** Every reminder: 20 rows, then the next 20, as in System. */
export function CommunityRemindersScreen({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const { ready, authenticated } = useAuthReady();
  const off = useMessagesStore((s) => s.off);
  const reminders = useCommunityStore((s) => s.reminders);
  const { loadReminders, loadMoreReminders } = useCommunityStore.getState();
  const enabled = ready && authenticated && !off;
  useEffect(() => {
    if (enabled) void loadReminders();
  }, [enabled, loadReminders]);
  const canLoadMore = reminders.load === 'ready' && reminders.next != null && reminders.more === 'idle';
  const sentinel = useEndOfList(canLoadMore, () => void loadMoreReminders(), reminders.items.length);

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="community-reminders-screen">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4">
          <BackLink href={messagesHref(locale)} label={tNav('messages')} />
          <MarkAllReminders />
        </div>
        <div className="mx-auto w-full max-w-content px-4 pb-3">
          <h1 className="text-xl font-semibold text-workspace-text">{t('community.reminders')}</h1>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {off ? (
            <EmptyLine icon={Bell}>{t('community.remindersEmpty')}</EmptyLine>
          ) : reminders.load === 'error' ? (
            <button type="button" onClick={() => void loadReminders()} className={ACTION} data-testid="community-reminders-error">
              {tStates('retry')}
            </button>
          ) : reminders.load !== 'ready' ? (
            <Skeleton testId="community-reminders-loading" />
          ) : reminders.items.length === 0 ? (
            <EmptyLine icon={Bell}>{t('community.remindersEmpty')}</EmptyLine>
          ) : (
            <>
              <ReminderRows locale={locale} items={reminders.items} />
              {reminders.next != null ? (
                <div ref={sentinel} className="flex min-h-11 items-center justify-center" data-testid="community-reminders-more">
                  {reminders.more === 'error' ? (
                    <button type="button" onClick={() => void loadMoreReminders()} className={ACTION} data-testid="community-reminders-more-retry">
                      {tStates('retry')}
                    </button>
                  ) : reminders.more === 'loading' ? (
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
