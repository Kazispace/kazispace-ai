'use client';

import { AllTab } from '@/components/listening/all-tab';
import { ListeningScreen } from '@/components/listening/listening-screen';

/** KAZI-1737: Listening's All tab (kazispace-ui easy-listening.md). A link to a tab opens that tab. */
export default function ListeningAllPage({ params }: { params: { locale: string } }) {
  return (
    <ListeningScreen locale={params.locale} tab="all">
      {({ band }) => <AllTab locale={params.locale} band={band} />}
    </ListeningScreen>
  );
}
