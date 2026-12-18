'use client';

import { CasePlayerScreen } from '@/components/radio/case-player';

/** KAZI-1705: a mystery case in the player. */
export default function RadioCasePage({ params }: { params: { locale: string; caseId: string } }) {
  return <CasePlayerScreen locale={params.locale} caseId={decodeURIComponent(params.caseId)} />;
}
