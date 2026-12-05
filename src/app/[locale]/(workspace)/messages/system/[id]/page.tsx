'use client';

import { SystemMessageScreen } from '@/components/messages/system-message-screen';
import { systemMessageIdOf } from '@/lib/messages/routes';

/** KAZI-1603: a system message (kazispace-ui messages.md, A message). */
export default function SystemMessagePage({ params }: { params: { locale: string; id: string } }) {
  return <SystemMessageScreen locale={params.locale} id={systemMessageIdOf(params.id)} />;
}
