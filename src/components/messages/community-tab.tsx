'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bell, Bookmark, ChevronRight, LayoutGrid, Search, UserPen, Users } from 'lucide-react';

import { CommunityNameSheet } from '@/components/messages/community-name-sheet';
import { ACTION, ROW, Skeleton, groupKindName } from '@/components/messages/community-parts';
import { MarkAllReminders, ReminderRows } from '@/components/messages/community-reminders';
import { UnreadDot } from '@/components/messages/unread-dot';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useCommunityStore } from '@/lib/messages/community-store';
import { communityRemindersHref, groupFindHref, groupHref, savedPostsHref } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';
import { markNavIntent } from '@/lib/perf/nav-intent';
import type { CommunityGroup } from '@/types/messages';
import { LIST_GROUP, SECTION_TITLE, STATIC_ROW } from '@/components/messages/list-group';
import { cn } from '@/lib/utils';
import { EmptyLine } from '@/components/messages/empty-line';

/** The tab shows the newest five reminders; See all opens the rest. */
export const REMINDERS_IN_TAB = 5;

/**
 * The Community tab (KAZI-1603; messages.md, Tabs: Community and Community in full): Replies and notices,
 * Public boards, Groups, in this order. A section with nothing in it says so in one line; it is never left
 * out. Public boards do not exist on the server yet: that section shows its empty line and nothing to tap.
 *
 * The sections load on their own, when the tab is shown and again each time it is shown anew. While
 * Messages is switched off on the server they show their empty lines and ask for nothing.
 */
export function CommunityTab({ locale, active = true }: { locale: string; active?: boolean }) {
  const t = useTranslations('messages');
  const { ready, authenticated } = useAuthReady();
  const off = useMessagesStore((s) => s.off);
  const popularNew = useCommunityStore((s) => s.groups.popularNew);
  const enabled = ready && authenticated && !off && active;
  useEffect(() => {
    if (!enabled) return;
    const { loadReminders, loadGroups, loadProfile } = useCommunityStore.getState();
    void loadReminders();
    void loadGroups();
    void loadProfile();
  }, [enabled]);
  const waiting = !ready || !authenticated;

  return (
    <div className="space-y-6">
      <section aria-labelledby="messages-community-reminders" data-testid="messages-community-reminders">
        <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
          <h2 id="messages-community-reminders" className={SECTION_TITLE}>
            {t('community.reminders')}
          </h2>
          {off ? null : <MarkAllReminders />}
        </div>
        <RemindersSection locale={locale} off={off} waiting={waiting} />
      </section>
      <section aria-labelledby="messages-community-boards" data-testid="messages-community-boards">
        <h2 id="messages-community-boards" className={cn('mb-2', SECTION_TITLE)}>
          {t('community.boards')}
        </h2>
        <EmptyLine icon={LayoutGrid}>{t('community.boardsEmpty')}</EmptyLine>
      </section>
      <section aria-labelledby="messages-community-groups" data-testid="messages-community-groups">
        <h2 id="messages-community-groups" className={cn('mb-2 flex items-center gap-2', SECTION_TITLE)}>
          {t('community.groups')}
          {popularNew && !off ? <UnreadDot testId="community-groups-dot" /> : null}
        </h2>
        {popularNew && !off ? (
          <p className="mb-2 text-xs text-workspace-secondary" data-testid="community-popular-new">
            {t('community.popularNew')}
          </p>
        ) : null}
        <GroupsSection locale={locale} off={off} waiting={waiting} />
      </section>
    </div>
  );
}

function RemindersSection({ locale, off, waiting }: { locale: string; off: boolean; waiting: boolean }) {
  const t = useTranslations('messages');
  const tCommon = useTranslations('common');
  const tStates = useTranslations('states');
  const reminders = useCommunityStore((s) => s.reminders);
  if (off) return <EmptyLine icon={Bell}>{t('community.remindersEmpty')}</EmptyLine>;
  if (waiting || reminders.load === 'idle' || reminders.load === 'loading') return <Skeleton testId="community-reminders-loading" />;
  if (reminders.load === 'error') {
    return (
      <button type="button" onClick={() => void useCommunityStore.getState().loadReminders()} className={ACTION} data-testid="community-reminders-error">
        {tStates('retry')}
      </button>
    );
  }
  if (reminders.items.length === 0) return <EmptyLine icon={Bell}>{t('community.remindersEmpty')}</EmptyLine>;
  return (
    <>
      <ReminderRows locale={locale} items={reminders.items.slice(0, REMINDERS_IN_TAB)} />
      {reminders.items.length > REMINDERS_IN_TAB || reminders.next != null ? (
        <Link href={communityRemindersHref(locale)} onClick={() => markNavIntent()} className={ACTION} data-testid="community-reminders-all">
          {tCommon('seeAll')}
        </Link>
      ) : null}
    </>
  );
}

/** A group's row: its name, its kind and member count, and a chevron; "Waiting for approval" while the user waits. */
/**
 * KAZI-1617 (messages.md, Community): the three entry rows under Groups carry an icon, as Me's rows do; 24px in
 * `color.text.secondary` (List row). ❌ Former: no icon.
 */
const ENTRY_ICON = 'h-6 w-6 shrink-0 text-workspace-secondary';

export function GroupRow({ locale, group }: { locale: string; group: CommunityGroup }) {
  const t = useTranslations('messages');
  return (
    <Link href={groupHref(locale, group.id)} onClick={() => markNavIntent()} data-testid="community-group-row" className={ROW}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base text-workspace-text">{group.name}</span>
        <span className="mt-0.5 block truncate text-xs text-workspace-secondary">
          {groupKindName(t, group.kind)}
          {' · '}
          {t('community.group.members', { count: group.member_count })}
        </span>
      </span>
      {group.membership === 'pending' ? (
        <span className="shrink-0 text-xs text-workspace-secondary" data-testid="community-group-row-waiting">
          {t('community.group.waiting')}
        </span>
      ) : null}
      <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
    </Link>
  );
}

function GroupsSection({ locale, off, waiting }: { locale: string; off: boolean; waiting: boolean }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const groups = useCommunityStore((s) => s.groups);
  const nickname = useCommunityStore((s) => s.profile?.nickname ?? null);
  const [naming, setNaming] = useState(false);
  if (off) return <EmptyLine icon={Users}>{t('community.groupsEmpty')}</EmptyLine>;
  if (waiting || groups.load === 'idle' || groups.load === 'loading') return <Skeleton testId="community-groups-loading" />;
  if (groups.load === 'error') {
    return (
      <button type="button" onClick={() => void useCommunityStore.getState().loadGroups()} className={ACTION} data-testid="community-groups-error">
        {tStates('retry')}
      </button>
    );
  }
  return (
    <>
      {groups.items.length === 0 && groups.requests.length === 0 ? <EmptyLine icon={Users} className="mb-3">{t('community.groupsEmpty')}</EmptyLine> : null}
      <ul className={LIST_GROUP}>
        {groups.items.map((group) => (
          <li key={`group-${group.id}`}>
            <GroupRow locale={locale} group={group} />
          </li>
        ))}
        {/* A request for a new group that waits or was not approved: listed with its status, and opens nothing. */}
        {groups.requests.map((request) => (
          <li key={`request-${request.id}`} data-testid="community-request-row" data-status={request.status} className={STATIC_ROW}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base text-workspace-text">{request.name}</span>
              <span className="mt-0.5 block truncate text-xs text-workspace-secondary">{groupKindName(t, request.kind)}</span>
            </span>
            <span className="shrink-0 text-xs text-workspace-secondary">
              {request.status === 'rejected' ? t('community.request.rejected') : t('community.request.waiting')}
            </span>
          </li>
        ))}
        <li>
          <Link href={groupFindHref(locale)} onClick={() => markNavIntent()} data-testid="community-group-find" className={ROW}>
            <Search className={ENTRY_ICON} aria-hidden />
            <span className="min-w-0 flex-1 text-base text-workspace-text">{t('community.group.find')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
          </Link>
        </li>
        <li>
          <Link href={savedPostsHref(locale)} onClick={() => markNavIntent()} data-testid="community-saved-row" className={ROW}>
            <Bookmark className={ENTRY_ICON} aria-hidden />
            <span className="min-w-0 flex-1 text-base text-workspace-text">{t('community.saved')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
          </Link>
        </li>
        <li>
          <button type="button" onClick={() => setNaming(true)} data-testid="community-name-row" className={ROW}>
            <UserPen className={ENTRY_ICON} aria-hidden />
            <span className="min-w-0 flex-1 text-base text-workspace-text">{t('community.name.title')}</span>
            {nickname ? <span className="max-w-[50%] shrink-0 truncate text-sm text-workspace-secondary">{nickname}</span> : null}
            <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
          </button>
        </li>
      </ul>
      <CommunityNameSheet open={naming} onClose={() => setNaming(false)} />
    </>
  );
}
