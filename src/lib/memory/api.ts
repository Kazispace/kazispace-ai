/**
 * My memory API (KAZI-1792; kazispace-ui my-memory.md). Contract: kazispace-ui
 * `interfaces/openapi/client-api.json` 2.24.0, paths under `/api/v1/me/memory`.
 *
 * Every memory operation answers a plain `404 {"detail": "Not Found"}` on a server where memory is not
 * available; `apiRequest` relabels it `REGION_ACCOUNT_NOT_FOUND`. The one 404 memory sends itself is
 * `memory_not_found` (an item that no longer exists), so a 404 without that code is "not available".
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import type { MemoryDelete, MemoryEntry, MemoryList, MemorySettings } from '@/types/memory';

const BASE = '/api/v1/me/memory';

/** `404`: the item no longer exists (another device changed or deleted it). */
export const MEMORY_NOT_FOUND = 'memory_not_found';
/** `503`: memory cannot be reached right now. */
export const MEMORY_UNAVAILABLE = 'memory_unavailable';
/** `409` on the settings `PUT` (KAZI-1387): `live_room_remember_last` is not offered on this server. */
export const FEATURE_OFF = 'feature_off';

/**
 * Memory is not available for this user here: the Me row is hidden and the screen says it cannot load.
 *
 * ⚠ This leans on the backend's `memory_not_found` message ("No such memory.") not matching `apiRequest`'s
 * `/no account|没有账号|not found/i` region test: a message with "not found" in it would be relabelled
 * `REGION_ACCOUNT_NOT_FOUND` and read here as "memory off" (#424 review). The screen no longer leaves on it, so
 * a misread now shows "couldn't load" in place instead of sending the user back to Me.
 */
export function isMemoryOff(res: ApiResponse<unknown>): boolean {
  return !res.success && res.status === 404 && res.errorCode !== MEMORY_NOT_FOUND;
}

/** The item an action named is gone: drop its row, show no error. */
export function isMemoryGone(res: ApiResponse<unknown>): boolean {
  return !res.success && res.status === 404 && res.errorCode === MEMORY_NOT_FOUND;
}

export function getMemorySettings(): Promise<ApiResponse<MemorySettings>> {
  return apiRequest<MemorySettings>(`${BASE}/settings`);
}

export function putMemorySettings(memoryEnabled: boolean): Promise<ApiResponse<MemorySettings>> {
  return apiRequest<MemorySettings>(`${BASE}/settings`, {
    method: 'PUT',
    body: JSON.stringify({ memory_enabled: memoryEnabled }),
  });
}

/**
 * KAZI-1387 (my-memory.md 0.7, Remember my last live session): the Live Room switch, sent alone. `false` also
 * deletes the remembered session on the server, in the same request. `409 feature_off` where it is not offered.
 */
export function putLiveRoomRemember(on: boolean): Promise<ApiResponse<MemorySettings>> {
  return apiRequest<MemorySettings>(`${BASE}/settings`, {
    method: 'PUT',
    body: JSON.stringify({ live_room_remember_last: on }),
  });
}

export function listMemory(status: 'active' | 'archived', cursor?: string | null): Promise<ApiResponse<MemoryList>> {
  const q = new URLSearchParams({ status });
  if (cursor) q.set('cursor', cursor);
  return apiRequest<MemoryList>(`${BASE}?${q.toString()}`);
}

export function correctMemory(id: string, text: string): Promise<ApiResponse<MemoryEntry>> {
  return apiRequest<MemoryEntry>(`${BASE}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ text }),
  });
}

export function deleteMemory(id: string): Promise<ApiResponse<MemoryDelete>> {
  return apiRequest<MemoryDelete>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function restoreMemory(id: string): Promise<ApiResponse<MemoryEntry>> {
  return apiRequest<MemoryEntry>(`${BASE}/${encodeURIComponent(id)}/restore`, { method: 'POST' });
}

/** Group headings, in this order; `other` also takes any category not in the list (my-memory.md, The list). */
export const MEMORY_CATEGORIES = [
  'identity',
  'work',
  'education',
  'location',
  'interest',
  'preference',
  'contact',
  'recent',
  'other',
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

/** Attributes with a label (my-memory.md, Attribute labels); any other attribute shows no second line. */
export const MEMORY_ATTRIBUTES: ReadonlySet<string> = new Set([
  'name', 'nickname', 'age', 'birth_year', 'gender', 'hometown', 'marital_status', 'children', 'pet',
  'job_title', 'employer', 'industry', 'work_years', 'work_mode',
  'school', 'major', 'degree', 'graduation_year', 'studying',
  'city', 'district', 'moving_plan',
  'hobby', 'sport', 'music', 'reading', 'show', 'habit',
  'food', 'drink', 'learning_style', 'schedule', 'communication',
  'goal', 'health_note', 'language_level',
  'last_live_room',
]);

export function categoryOf(category: string): MemoryCategory {
  return (MEMORY_CATEGORIES as readonly string[]).includes(category) ? (category as MemoryCategory) : 'other';
}

/** Items grouped by category in the fixed order; empty groups left out; API order kept inside a group. */
export function groupByCategory(items: MemoryEntry[]): { category: MemoryCategory; items: MemoryEntry[] }[] {
  return MEMORY_CATEGORIES.map((category) => ({
    category,
    items: items.filter((i) => categoryOf(i.category) === category),
  })).filter((g) => g.items.length > 0);
}
