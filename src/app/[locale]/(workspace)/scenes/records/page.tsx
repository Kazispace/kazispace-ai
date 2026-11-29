'use client';

import { SceneRecords } from '@/components/scenes/scene-records';

/** KAZI-1502: the practice records (kazispace-ui scenario-english.md, Practice records). */
export default function SceneRecordsPage({ params }: { params: { locale: string } }) {
  return <SceneRecords locale={params.locale} />;
}
