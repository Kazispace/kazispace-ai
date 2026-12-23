'use client';

import { ListeningItemPage } from '@/components/listening/listening-item-page';
import { FUN_LISTENING_BANDS, type FunListeningBand } from '@/types/fun-listening';

/**
 * KAZI-1737: a practice, dictation or quote page (kazispace-ui easy-listening.md). The item id contains a
 * slash, so it is the rest of the path; `?from=` is the tab Back returns to (For you when missing).
 */
export default function ListeningItemRoute({
  params,
  searchParams,
}: {
  params: { locale: string; id: string[] };
  searchParams?: { from?: string; band?: string };
}) {
  const itemId = params.id.map((part) => decodeURIComponent(part)).join('/');
  const from = searchParams?.from === 'all' || searchParams?.from === 'history' ? searchParams.from : 'recommended';
  // `?band=` is the level the card showed (All); anything not a level is ignored.
  const band = (FUN_LISTENING_BANDS as readonly string[]).includes(searchParams?.band ?? '')
    ? (searchParams?.band as FunListeningBand)
    : null;
  return <ListeningItemPage locale={params.locale} itemId={itemId} from={from} initialBand={band} />;
}
