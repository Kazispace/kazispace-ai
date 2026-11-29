'use client';

import { TaskCard } from '@/components/scenes/task-card';

/** KAZI-1502: a scene's task card (kazispace-ui scenario-english.md, The task card). */
export default function SceneTaskCardPage({ params }: { params: { locale: string; key: string } }) {
  return <TaskCard locale={params.locale} cardKey={decodeURIComponent(params.key)} />;
}
