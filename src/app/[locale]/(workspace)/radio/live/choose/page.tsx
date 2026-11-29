'use client';

import { LivePicker } from '@/components/radio/live-section';

/** KAZI-1521: the Live picker (kazispace-ui live-room.md 0.15, The Live picker). */
export default function RadioLivePickerPage({ params }: { params: { locale: string } }) {
  return <LivePicker locale={params.locale} />;
}
