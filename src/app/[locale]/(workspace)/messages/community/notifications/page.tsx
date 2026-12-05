'use client';

import { CommunityRemindersScreen } from '@/components/messages/community-reminders';

/** KAZI-1603: every reminder of Replies and notices (kazispace-ui messages.md, Replies and notices). */
export default function CommunityRemindersPage({ params }: { params: { locale: string } }) {
  return <CommunityRemindersScreen locale={params.locale} />;
}
