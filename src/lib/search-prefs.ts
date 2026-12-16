/**
 * KAZI-1691 (design kazi-search-cap-defaults-v1.0.md §4): save the user's search choices.
 *
 * `preferences.search {deep, answer_language}` goes through PATCH /me, which the backend merges
 * under an optimistic lock (`preferences_updated_at`). A stale stamp is a 409
 * PREFERENCES_CONFLICT whose body carries the current stamp: try once more with it (GET /me only
 * when the body has none). With no profile row yet there is no stamp; the backend accepts that
 * first write with any stamp (backend #1791, kazispace-ai #379 review).
 */
import { getMe, patchMe } from '@/lib/api-client';
import type { ApiResponse, SearchAnswerLanguage, User } from '@/types';

export type SearchPrefsPatch = { deep?: boolean; answer_language?: SearchAnswerLanguage };

export const PREFERENCES_CONFLICT = 'PREFERENCES_CONFLICT';

export async function saveSearchPrefs(
  patch: SearchPrefsPatch,
  preferencesUpdatedAt: string | null | undefined
): Promise<ApiResponse<User>> {
  const send = (stamp: string) =>
    patchMe({ preferences: { search: patch }, preferences_updated_at: stamp });

  // No stamp yet (no profile row): the backend accepts the first write whatever stamp is sent.
  const first = await send(preferencesUpdatedAt || new Date().toISOString());
  if (first.success || first.errorCode !== PREFERENCES_CONFLICT) return first;

  const fromBody = first.errorDetail?.preferences_updated_at;
  if (typeof fromBody === 'string' && fromBody) return send(fromBody);
  const fresh = await getMe();
  if (!fresh.success || !fresh.data?.preferencesUpdatedAt) return first;
  return send(fresh.data.preferencesUpdatedAt);
}
