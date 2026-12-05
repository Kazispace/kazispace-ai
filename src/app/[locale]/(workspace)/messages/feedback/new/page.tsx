'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';

import { FeedbackForm } from '@/components/messages/feedback-form';

/**
 * The kind an answer chose comes in `?category=`. This page is pre-rendered, so the address is read on the
 * client, inside Suspense, as the plan page reads `?return=`.
 */
function FeedbackFormFromParams({ locale }: { locale: string }) {
  return <FeedbackForm locale={locale} category={useSearchParams()?.get('category') ?? null} />;
}

/** KAZI-1603: writing feedback (kazispace-ui messages.md, Writing feedback). */
export default function FeedbackFormPage({ params }: { params: { locale: string } }) {
  return (
    <Suspense fallback={<FeedbackForm locale={params.locale} category={null} />}>
      <FeedbackFormFromParams locale={params.locale} />
    </Suspense>
  );
}
