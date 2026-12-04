'use client';

import { SceneCustom } from '@/components/scenes/scene-custom';

/** KAZI-1582: making a scene (kazispace-ui scenario-english.md 0.11, Custom scenes). */
export default function SceneCustomPage({ params }: { params: { locale: string } }) {
  return <SceneCustom locale={params.locale} />;
}
