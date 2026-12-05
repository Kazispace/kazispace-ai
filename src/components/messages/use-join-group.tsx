'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { Sheet } from '@/components/messages/community-parts';
import { Button, buttonVariants } from '@/components/ui/button';
import { COMMUNITY_CODE_GROUP_LIMIT, COMMUNITY_CODE_REMOVED, joinGroup } from '@/lib/messages/api';
import { myGroupOfKind, useCommunityStore } from '@/lib/messages/community-store';
import { groupHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { CommunityGroup } from '@/types/messages';

/**
 * Joining a group, wherever Join is offered (messages.md, Groups): the group's home, and the places that say
 * "Join this group to post, comment or like".
 *
 * Already in a group of this kind: a dialog names the other group and opens it; the app does not leave it for
 * the user. The server names that group except when two joins land together: then it is taken from the
 * user's own groups, and if none is found there the dialog has no action. Removed from this group: learnt
 * from the refused tap, and remembered for as long as the screen that holds this stays open.
 */
export function useJoinGroup(locale: string, onJoined: (group: CommunityGroup) => void): {
  join: (group: CommunityGroup) => Promise<void>;
  busy: boolean;
  removed: boolean;
  dialog: ReactNode;
} {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const tCommon = useTranslations('common');
  const showToast = useUIStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [limit, setLimit] = useState<{ id: number | null; name: string | null } | null>(null);

  const join = async (group: CommunityGroup) => {
    if (busy) return;
    setBusy(true);
    const res = await joinGroup(group.id);
    if (res.success && res.data) {
      onJoined(res.data);
      void useCommunityStore.getState().loadGroups();
    } else if (res.errorCode === COMMUNITY_CODE_REMOVED) {
      setRemoved(true);
    } else if (res.errorCode === COMMUNITY_CODE_GROUP_LIMIT) {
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

  const dialog = (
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
  );

  return { join, busy, removed, dialog };
}
