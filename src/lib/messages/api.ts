/**
 * Messages API (KAZI-1603; kazispace-ui `docs/patterns/messages.md`, Data). Every call goes through
 * `apiRequest`, so the app's language is sent and the text comes back in it.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json` (2.1.0), paths under `/api/v1/messages`.
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import type { MessagesSummary, NotificationSettings, NotificationSwitch, SystemMessagePage } from '@/types/messages';

const BASE = '/api/v1/messages';

export const SYSTEM_PAGE_SIZE = 20;

/**
 * Messages is switched off on a server: every operation answers a plain `404`. The app then shows the empty
 * lines and no error (Data). Read from the status: `apiRequest` rewrites the code of a plain 404.
 */
export function isMessagesOff(res: ApiResponse<unknown>): boolean {
  return res.status === 404;
}

export function getMessagesSummary(): Promise<ApiResponse<MessagesSummary>> {
  return apiRequest<MessagesSummary>(`${BASE}/summary`);
}

export function getSystemMessages(before: number | null): Promise<ApiResponse<SystemMessagePage>> {
  const query = new URLSearchParams({ limit: String(SYSTEM_PAGE_SIZE) });
  if (before != null) query.set('before', String(before));
  return apiRequest<SystemMessagePage>(`${BASE}/notifications?${query.toString()}`);
}

/** `ids` for the rows opened, or `all: true` for Mark all as read. */
export function markSystemMessagesRead(what: { ids: number[] } | { all: true }): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/notifications/read`, { method: 'POST', body: JSON.stringify(what) });
}

/** Refused with `409 mc_security_not_deletable` for a message that cannot be deleted. */
export function deleteSystemMessage(id: number): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/notifications/${id}`, { method: 'DELETE' });
}

/** Every message that can be deleted goes, read or not; Account security messages stay. */
export function clearSystemMessages(): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/notifications/clear`, { method: 'POST' });
}

export function getNotificationSettings(): Promise<ApiResponse<NotificationSettings>> {
  return apiRequest<NotificationSettings>(`${BASE}/settings`);
}

/** Sends only the switch that changed. Account security is not in the type: an app never sends it. */
export function putNotificationSetting(name: NotificationSwitch, on: boolean): Promise<ApiResponse<NotificationSettings>> {
  return apiRequest<NotificationSettings>(`${BASE}/settings`, { method: 'PUT', body: JSON.stringify({ [name]: on }) });
}
