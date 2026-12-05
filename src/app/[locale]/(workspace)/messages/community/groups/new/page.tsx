'use client';

import { GroupRequestForm } from '@/components/messages/group-request-form';

/** KAZI-1603: asking for a new group (kazispace-ui messages.md, Groups). */
export default function GroupRequestPage({ params }: { params: { locale: string } }) {
  return <GroupRequestForm locale={params.locale} />;
}
