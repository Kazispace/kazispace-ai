'use client';

import { FaqListScreen } from '@/components/messages/faq-screens';

/** KAZI-1603: every frequently asked question (kazispace-ui messages.md, Rows). */
export default function FaqListPage({ params }: { params: { locale: string } }) {
  return <FaqListScreen locale={params.locale} />;
}
