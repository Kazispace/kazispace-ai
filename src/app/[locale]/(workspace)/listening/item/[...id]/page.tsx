'use client';

import { ListeningItemPage } from '@/components/listening/listening-item-page';

/**
 * KAZI-1737: a practice, dictation or quote page (kazispace-ui easy-listening.md). The item id contains a
 * slash, so it is the rest of the path; `?from=` is the tab Back returns to (For you when missing).
 */
export default function ListeningItemRoute({
  params,
  searchParams,
}: {
  params: { locale: string; id: string[] };
  searchParams?: { from?: string };
}) {
  const itemId = params.id.map((part) => decodeURIComponent(part)).join('/');
  const from = searchParams?.from === 'all' || searchParams?.from === 'history' ? searchParams.from : 'recommended';
  return <ListeningItemPage locale={params.locale} itemId={itemId} from={from} />;
}
