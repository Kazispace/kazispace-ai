'use client';

import { GroupFind } from '@/components/messages/group-find';

/** KAZI-1603: finding a group (kazispace-ui messages.md, Groups). */
export default function GroupFindPage({ params }: { params: { locale: string } }) {
  return <GroupFind locale={params.locale} />;
}
