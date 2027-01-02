/**
 * Save part of the user's `preferences` through PATCH /me, which the backend merges under an optimistic lock
 * (`preferences_updated_at`). A stale stamp is a 409 PREFERENCES_CONFLICT whose body carries the current stamp: try
 * once more with it (GET /me only when the body has none). With no profile row yet there is no stamp; the backend
 * accepts that first write with any stamp (backend #1791, kazispace-ai #379 review).
 */
import { getMe, patchMe, type PatchMeBody } from '@/lib/api-client';
import type { ApiResponse, User } from '@/types';

export const PREFERENCES_CONFLICT = 'PREFERENCES_CONFLICT';

export async function savePreferences(
  preferences: NonNullable<PatchMeBody['preferences']>,
  preferencesUpdatedAt: string | null | undefined,
  /** Other `PATCH /me` fields saved in the same request (KAZI-1841: the welcome's birth year and month). */
  also: Omit<PatchMeBody, 'preferences' | 'preferences_updated_at'> = {}
): Promise<ApiResponse<User>> {
  const send = (stamp: string) => patchMe({ ...also, preferences, preferences_updated_at: stamp });

  // No stamp yet (no profile row): the backend accepts the first write whatever stamp is sent.
  const first = await send(preferencesUpdatedAt || new Date().toISOString());
  if (first.success || first.errorCode !== PREFERENCES_CONFLICT) return first;

  const fromBody = first.errorDetail?.preferences_updated_at;
  if (typeof fromBody === 'string' && fromBody) return send(fromBody);
  const fresh = await getMe();
  if (!fresh.success || !fresh.data?.preferencesUpdatedAt) return first;
  return send(fresh.data.preferencesUpdatedAt);
}
