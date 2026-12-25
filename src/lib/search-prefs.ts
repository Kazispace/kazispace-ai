/**
 * KAZI-1691 (design kazi-search-cap-defaults-v1.0.md §4): save the user's search choices,
 * `preferences.search {deep, answer_language}`. The lock and its retry are in `savePreferences`.
 */
import { savePreferences } from '@/lib/save-preferences';
import type { ApiResponse, SearchAnswerLanguage, User } from '@/types';

export { PREFERENCES_CONFLICT } from '@/lib/save-preferences';

export type SearchPrefsPatch = { deep?: boolean; answer_language?: SearchAnswerLanguage };

export function saveSearchPrefs(
  patch: SearchPrefsPatch,
  preferencesUpdatedAt: string | null | undefined
): Promise<ApiResponse<User>> {
  return savePreferences({ search: patch }, preferencesUpdatedAt);
}
