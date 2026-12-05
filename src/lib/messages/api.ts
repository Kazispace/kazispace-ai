/**
 * Messages API (KAZI-1603; kazispace-ui `docs/patterns/messages.md`, Data). Every call goes through
 * `apiRequest`, so the app's language is sent and the text comes back in it.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json` (2.1.0), paths under `/api/v1/messages`.
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import type {
  FaqItem,
  FeedbackPage,
  FeedbackThread,
  FeedbackTicket,
  MessagesSummary,
  NotificationSettings,
  NotificationSwitch,
  SystemMessagePage,
} from '@/types/messages';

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

// ── Feedback (messages.md, Feedback in full) ────────────────────────────────

export const FEEDBACK_TEXT_MAX = 2000;
export const FEEDBACK_SCREENSHOTS_MAX = 4;
export const FEEDBACK_SCREENSHOT_MAX_MB = 5;
export const FEEDBACK_SCREENSHOT_TYPES: readonly string[] = ['image/jpeg', 'image/png'];
/** Five open at a time; the copy names the number. The app does not count feedback itself. */
export const FEEDBACK_OPEN_MAX = 5;
/** A feedback left in Replied this long with nothing from the user is closed by the server. */
export const FEEDBACK_AUTO_CLOSE_DAYS = 14;

export const FEEDBACK_CODE_TOO_MANY_OPEN = 'mc_feedback_too_many_open';
export const FEEDBACK_CODE_DAILY_LIMIT = 'mc_feedback_daily_limit';
export const FEEDBACK_CODE_ATTACHMENT = 'mc_attachment_invalid';
export const FEEDBACK_CODE_CLOSED = 'mc_ticket_closed';

/** The questions and answers, in the app's language (English where none is written in it). */
export function getFaq(): Promise<ApiResponse<{ items: FaqItem[] }>> {
  return apiRequest<{ items: FaqItem[] }>(`${BASE}/faq`);
}

export function getFeedbackList(before: number | null): Promise<ApiResponse<FeedbackPage>> {
  const query = new URLSearchParams({ limit: String(SYSTEM_PAGE_SIZE) });
  if (before != null) query.set('before', String(before));
  return apiRequest<FeedbackPage>(`${BASE}/feedback?${query.toString()}`);
}

export interface FeedbackWrite {
  text: string;
  /** The ids of the screenshots already uploaded. */
  attachments: string[];
}

export function createFeedback(body: FeedbackWrite & { category: string }): Promise<ApiResponse<FeedbackTicket>> {
  return apiRequest<FeedbackTicket>(`${BASE}/feedback`, { method: 'POST', body: JSON.stringify(body) });
}

/** Asking for a conversation is what marks it read. */
export function getFeedback(id: number): Promise<ApiResponse<FeedbackThread>> {
  return apiRequest<FeedbackThread>(`${BASE}/feedback/${id}`);
}

/** Answers with the feedback's fields, the new status among them. `409 mc_ticket_closed` once closed. */
export function addFeedbackMessage(id: number, body: FeedbackWrite): Promise<ApiResponse<FeedbackTicket>> {
  return apiRequest<FeedbackTicket>(`${BASE}/feedback/${id}/messages`, { method: 'POST', body: JSON.stringify(body) });
}

export function closeFeedback(id: number): Promise<ApiResponse<FeedbackTicket>> {
  return apiRequest<FeedbackTicket>(`${BASE}/feedback/${id}/close`, { method: 'POST' });
}

/**
 * A screenshot is uploaded when picked, with the app's usual upload and `category` set to `documents`; the id
 * it answers with goes into `attachments`. Called directly, not through `uploadFile`, whose stand-in answer
 * for a server that is not there would put an id here that no server holds.
 */
export function uploadScreenshot(file: File): Promise<ApiResponse<{ file_id: string }>> {
  const form = new FormData();
  form.append('file', file);
  form.append('category', 'documents');
  return apiRequest<{ file_id: string }>('/api/v1/files/upload', { method: 'POST', body: form as unknown as BodyInit });
}

/** Removes a screenshot that was uploaded and never sent. Never one that was sent. */
export function deleteScreenshot(fileId: string): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`/api/v1/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
}
