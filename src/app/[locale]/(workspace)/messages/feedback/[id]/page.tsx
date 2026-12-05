'use client';

import { FeedbackThread } from '@/components/messages/feedback-thread';
import { messageIdOf } from '@/lib/messages/routes';

/** KAZI-1603: a conversation (kazispace-ui messages.md, A conversation). */
export default function FeedbackThreadPage({ params }: { params: { locale: string; id: string } }) {
  return <FeedbackThread locale={params.locale} id={messageIdOf(params.id)} />;
}
