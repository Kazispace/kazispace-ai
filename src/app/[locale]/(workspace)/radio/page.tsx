'use client';

import { ListeningScreen } from '@/components/listening/listening-screen';
import { RadioHomeScreen } from '@/components/radio/radio-home';

/**
 * KAZI-1209: the personal radio's home (kazispace-ui personal-radio.md, Radio home), since KAZI-1737 Listening's
 * Radio tab (D72 (3)): Listening's header and row of tabs above it, the home unchanged inside. The China site
 * never reaches here: its radio addresses open Listening (`middleware.ts`).
 */
export default function RadioPage({ params }: { params: { locale: string } }) {
  return (
    <ListeningScreen locale={params.locale} tab="radio">
      {() => <RadioHomeScreen locale={params.locale} />}
    </ListeningScreen>
  );
}
