'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { BackLink } from '@/components/navigation/back-link';
import { sendScenarioEnd } from '@/lib/scenario/api';
import { scenesHref } from '@/lib/scenario/routes';
import { takeStartedScene, type StartedScene } from '@/lib/scenario/session';

/**
 * The scene screen (KAZI-1502). ⚠ **Not built yet: this is the first of the frontend's slices** (the scene
 * list, the task card, the disclaimer and Start). Until the talk itself lands (recording, answers, progress,
 * closing, review: scenario-english.md, The scene screen), this screen ends the scene it was handed and says
 * so, so that a scene started here is never left open on the server. It is replaced, not extended, by the
 * real screen.
 *
 * Opened with no scene in hand (a reload, a link): back to the scene list, as the real screen will do.
 */
export function SceneScreen({ locale }: { locale: string }) {
  const tNav = useTranslations('nav');
  const tStudio = useTranslations('studio');
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [scene] = useState<StartedScene | null>(() => takeStartedScene());

  useEffect(() => {
    if (!scene) {
      routerRef.current.replace(scenesHref(locale));
      return;
    }
    sendScenarioEnd(scene.session.session_id, 'user_end');
  }, [scene, locale]);

  if (!scene) return null;
  return (
    <div className="h-full overflow-y-auto bg-gray-bg" data-testid="scene-screen-stub">
      <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
        <BackLink href={scenesHref(locale)} label={tNav('scenes')} />
        <h1 className="text-xl font-semibold text-workspace-text">{scene.session.card.title_zh}</h1>
        <p className="text-sm text-workspace-muted">{tStudio('comingSoon')}</p>
      </main>
    </div>
  );
}
