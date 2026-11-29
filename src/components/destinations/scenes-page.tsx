'use client';

import { SceneList } from '@/components/scenes/scene-list';

/**
 * Scenes: practical English (KAZI-1485, kazispace-ui D36). Since KAZI-1502 the destination is Scenario
 * English's scene list (kazispace-ui scenario-english.md); it keeps the placeholder (`studio.comingSoon`,
 * nothing to tap) while Scenario English is switched off or not open to the user.
 */
export function ScenesPage({ locale }: { locale: string }) {
  return <SceneList locale={locale} />;
}
