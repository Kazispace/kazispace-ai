'use client';

import { GroupHome } from '@/components/messages/group-home';
import { messageIdOf } from '@/lib/messages/routes';

/** KAZI-1603: a group's home and its posts (kazispace-ui messages.md, Groups and Posts). */
export default function GroupHomePage({ params }: { params: { locale: string; id: string } }) {
  return <GroupHome locale={params.locale} id={messageIdOf(params.id)} />;
}
