'use client';

/**
 * KAZI-1733 (kazispace-ui D71; live-room.md, "Name on the China site"): on the China site Live Room is
 * Buddy Dialogue (好友对话), and its picker, card and Live screen read `buddy.*`, which has the same keys as
 * `radio.live.*`. Every other site keeps `radio.live.*`.
 *
 * While the site is not known yet (the server render and hydration) it reads `buddy.*`, as `useChinaSite`'s
 * callers treat that moment as the China site: no host wording ever flashes there.
 */
import { useTranslations } from 'next-intl';

import { useChinaSite } from '@/lib/china-site';

export type LiveCopyNamespace = 'buddy' | 'radio.live';

export function liveCopyNamespace(chinaSite: boolean | null): LiveCopyNamespace {
  return chinaSite === false ? 'radio.live' : 'buddy';
}

/** `useTranslations('radio.live')` (or one of its parts), with Buddy Dialogue's copy on the China site. */
export function useLiveTranslations(part?: 'consent' | 'disclaimer') {
  const ns = liveCopyNamespace(useChinaSite());
  return useTranslations(part ? `${ns}.${part}` : ns);
}
