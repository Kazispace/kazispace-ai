'use client';

import { useTranslations } from 'next-intl';

import { MessagesSection } from '@/components/messages/messages-section';

/**
 * The Community tab (messages.md, Tabs: Community): Replies and notices, Public boards, Groups, in this
 * order. Public boards do not exist on the server yet: that section shows its empty line and nothing to tap.
 *
 * KAZI-1603, first part: the sections and their empty lines only. Reminders and groups come with the
 * Community screens; until then nothing here asks the server.
 */
export function CommunityTab() {
  const t = useTranslations('messages');
  return (
    <div className="space-y-6">
      <MessagesSection id="community-reminders" title={t('community.reminders')}>
        <p className="text-sm text-workspace-secondary">{t('community.remindersEmpty')}</p>
      </MessagesSection>
      <MessagesSection id="community-boards" title={t('community.boards')}>
        <p className="text-sm text-workspace-secondary">{t('community.boardsEmpty')}</p>
      </MessagesSection>
      <MessagesSection id="community-groups" title={t('community.groups')}>
        <p className="text-sm text-workspace-secondary">{t('community.groupsEmpty')}</p>
      </MessagesSection>
    </div>
  );
}
