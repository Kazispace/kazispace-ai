'use client';

import { MyMemory } from '@/components/memory/my-memory';

/** KAZI-1792: My memory (kazispace-ui my-memory.md). */
export default function MyMemoryPage({ params }: { params: { locale: string } }) {
  return <MyMemory locale={params.locale} />;
}
