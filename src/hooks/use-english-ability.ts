'use client';

import { useQuery } from '@tanstack/react-query';

import { getEnglishAbility } from '@/lib/english-api';
import type { EnglishAbility } from '@/types/english-ability';

/** Backend gate off (`ET_ABILITY_PANEL_ENABLED`) — the panel renders no ability block. */
export const ABILITY_NOT_ENABLED_CODE = 'ET_ABILITY_NOT_ENABLED';

export type EnglishAbilityState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; ability: EnglishAbility };

class AbilityUnavailable extends Error {}

/**
 * Gate off (`503` + `ET_ABILITY_NOT_ENABLED`) or a host without the route (`404`) ⇒ not a
 * fault. A bare 503 (gateway / load balancer) is a transient error: it keeps the retry.
 */
export function isAbilityUnavailable(res: { errorCode?: string; status?: number }): boolean {
  return res.errorCode === ABILITY_NOT_ENABLED_CODE || res.status === 404;
}

async function fetchAbility(): Promise<EnglishAbility> {
  const res = await getEnglishAbility();
  if (res.success && res.data) return res.data;
  if (isAbilityUnavailable(res)) throw new AbilityUnavailable(res.error ?? 'unavailable');
  throw new Error(res.error ?? 'Failed to load ability');
}

/**
 * KAZI-1069 — passive pull: mounted only while the panel is open, so opening it fetches.
 * `refreshKey` is the id of the newest graded turn; a new one refetches while open.
 *
 * KAZIOP-96 — `refetchOnMount: 'always'` is for readers that must show the server's reading as of opening
 * (Exam's Passport mode). Without it a reading cached under the same key less than 30 s ago (`staleTime`) is
 * served as is: the start-level card reads `['english-ability','none']` on the Exam page, so a passport opened
 * right after an objective practice showed the pre-practice scores. With `'always'` the mount refetches, and
 * until that fetch settles the state is `loading` — the cached reading is ⛔ not drawn as if current. Readers
 * mounting together on the same key still share one request. Other readers keep the 30 s cache.
 */
export function useEnglishAbility({
  enabled,
  refreshKey,
  refetchOnMount,
}: {
  enabled: boolean;
  refreshKey: string | null;
  refetchOnMount?: boolean | 'always';
}) {
  const query = useQuery({
    queryKey: ['english-ability', refreshKey ?? 'none'] as const,
    queryFn: fetchAbility,
    enabled,
    staleTime: 30_000,
    retry: (count, error) => !(error instanceof AbilityUnavailable) && count < 1,
    placeholderData: (previous) => previous,
    ...(refetchOnMount === undefined ? {} : { refetchOnMount }),
  });
  // KAZIOP-96: the mount's own fetch has not settled yet ⇒ whatever is cached predates opening.
  const awaitingMountFetch =
    refetchOnMount === 'always' && enabled && query.isFetching && !query.isFetchedAfterMount;

  let state: EnglishAbilityState;
  if (awaitingMountFetch) state = { kind: 'loading' };
  else if (query.error instanceof AbilityUnavailable) state = { kind: 'unavailable' };
  else if (query.data) state = { kind: 'ready', ability: query.data };
  else if (query.error) {
    state = {
      kind: 'error',
      message: query.error instanceof Error ? query.error.message : 'error',
    };
  } else state = { kind: 'loading' };

  return { state, refetch: query.refetch };
}
