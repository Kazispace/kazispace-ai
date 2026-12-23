'use client';

import { ForYouTab } from '@/components/listening/for-you-tab';
import { ListeningScreen } from '@/components/listening/listening-screen';

/** KAZI-1737: Listening's For you tab (kazispace-ui easy-listening.md). A link to a tab opens that tab. */
export default function ListeningRecommendedPage({ params }: { params: { locale: string } }) {
  return (
    <ListeningScreen locale={params.locale} tab="recommended">
      {({ band }) => <ForYouTab locale={params.locale} band={band} />}
    </ListeningScreen>
  );
}
