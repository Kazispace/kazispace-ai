/**
 * KAZI-1691 (design kazi-search-cap-defaults-v1.0.md §4): save the user's search choices.
 *
 * `preferences.search {deep, answer_language}` goes through PATCH /me, which the backend merges
 * under an optimistic lock (`preferences_updated_at`). A stale stamp is a 409
 * PREFERENCES_CONFLICT: re-read GET /me for the current stamp and try once more.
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

  // No stamp yet (no profile row): the backend answers 409 with the real one, handled below.
  const first = await send(preferencesUpdatedAt || new Date().toISOString());
  if (first.success || first.errorCode !== PREFERENCES_CONFLICT) return first;

  const fresh = await getMe();
  if (!fresh.success || !fresh.data?.preferencesUpdatedAt) return first;
  return send(fresh.data.preferencesUpdatedAt);
}
