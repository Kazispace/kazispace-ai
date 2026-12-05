'use client';

import { FaqAnswerScreen } from '@/components/messages/faq-screens';
import { messageIdOf } from '@/lib/messages/routes';

/** KAZI-1603: an answer (kazispace-ui messages.md, An answer). */
export default function FaqAnswerPage({
  params,
  searchParams,
}: {
  params: { locale: string; id: string };
  searchParams?: { from?: string };
}) {
  return <FaqAnswerScreen locale={params.locale} id={messageIdOf(params.id)} fromForm={searchParams?.from === 'form'} />;
}
