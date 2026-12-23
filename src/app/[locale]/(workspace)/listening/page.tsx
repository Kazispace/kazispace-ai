'use client';

import { ListeningScreen } from '@/components/listening/listening-screen';

/**
 * KAZI-1737: Listening opened from the tab bar, the rail or its address (kazispace-ui D72, easy-listening.md
 * "Ways in"): it opens the tab the user was on last; the first time, For you.
 */
export default function ListeningPage({ params }: { params: { locale: string } }) {
  return <ListeningScreen locale={params.locale} tab={null} />;
}
