'use client';

import { HistoryTab } from '@/components/listening/history-tab';
import { ListeningScreen } from '@/components/listening/listening-screen';

/** KAZI-1737: Listening's History tab (kazispace-ui easy-listening.md). A link to a tab opens that tab. */
export default function ListeningHistoryPage({ params }: { params: { locale: string } }) {
  return (
    <ListeningScreen locale={params.locale} tab="history">
      {/* `aigc_label` decides the AI label; when `GET home` failed, act as if it were true. */}
      {({ home }) => (
        <HistoryTab locale={params.locale} labelled={!(home.access === 'open' && home.home?.aigc_label === false)} />
      )}
    </ListeningScreen>
  );
}
