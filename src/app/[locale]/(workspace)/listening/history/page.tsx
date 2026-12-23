'use client';

import { ListeningScreen } from '@/components/listening/listening-screen';

/** KAZI-1737: Listening's History tab (kazispace-ui easy-listening.md). A link to a tab opens that tab. */
export default function ListeningHistoryPage({ params }: { params: { locale: string } }) {
  return <ListeningScreen locale={params.locale} tab="history" />;
}
