'use client';

import { SceneReview } from '@/components/scenes/scene-review';

/** KAZI-1502: a scene's review (kazispace-ui scenario-english.md, Review). */
export default function SceneReviewPage({ params }: { params: { locale: string; sessionId: string } }) {
  return <SceneReview locale={params.locale} sessionId={decodeURIComponent(params.sessionId)} />;
}
