'use client';

import { SceneScreen } from '@/components/scenes/scene-screen';

/** KAZI-1502: the scene screen (kazispace-ui scenario-english.md, The scene screen). */
export default function ScenePlayPage({ params }: { params: { locale: string } }) {
  return <SceneScreen locale={params.locale} />;
}
