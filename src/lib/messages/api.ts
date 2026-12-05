/**
 * Messages API (KAZI-1603; kazispace-ui `docs/patterns/messages.md`, Data). Every call goes through
 * `apiRequest`, so the app's language is sent and the text comes back in it.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json` (2.1.0), paths under `/api/v1/messages`.
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import type {
  CommunityGroup,
  CommunityGroupPage,
  CommunityGroupRequest,
  CommunityPost,
  CommunityPostPage,
  CommunityPostThread,
  CommunityProfile,
  CommunityReminderPage,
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

// ── Community (messages.md, Community in full) ──────────────────────────────

export const COMMUNITY_NAME_MIN = 2;
export const COMMUNITY_NAME_MAX = 24;
export const GROUP_SEARCH_MAX = 60;
export const GROUP_NAME_MAX = 100;
export const GROUP_NAME_EN_MAX = 120;
export const GROUP_REGION_MAX = 64;
export const GROUP_INTRO_MAX = 2000;

export const COMMUNITY_CODE_NAME_TAKEN = 'mc_nickname_taken';
export const COMMUNITY_CODE_NAME_REQUIRED = 'mc_nickname_required';
export const COMMUNITY_CODE_GROUP_LIMIT = 'mc_group_limit';
export const COMMUNITY_CODE_REMOVED = 'mc_removed';
export const COMMUNITY_CODE_REQUEST_OPEN = 'mc_group_request_open';
export const COMMUNITY_CODE_ADULT_ONLY = 'mc_adult_only';
export const COMMUNITY_CODE_MUTED = 'mc_muted';
/** With `409` on a request for a new group: a group of this kind and name exists or was asked for. */
export const COMMUNITY_CODE_BAD_REQUEST = 'mc_bad_request';

function paged(path: string, params: Record<string, string | number | boolean | null | undefined>): string {
  const query = new URLSearchParams({ limit: String(SYSTEM_PAGE_SIZE) });
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== '' && value !== false) query.set(key, String(value));
  }
  return `${BASE}${path}?${query.toString()}`;
}

/** Replies and notices: the same paging and the same item fields as System. */
export function getCommunityReminders(before: number | null): Promise<ApiResponse<CommunityReminderPage>> {
  return apiRequest<CommunityReminderPage>(paged('/community/notifications', { before }));
}

/** Marks every reminder read. The server has no way to mark one. */
export function markCommunityRead(): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/community/read`, { method: 'POST' });
}

export function getCommunityProfile(): Promise<ApiResponse<CommunityProfile>> {
  return apiRequest<CommunityProfile>(`${BASE}/profile`);
}

/** `409 mc_nickname_taken` when another user has the name. */
export function putCommunityName(nickname: string): Promise<ApiResponse<CommunityProfile>> {
  return apiRequest<CommunityProfile>(`${BASE}/profile`, { method: 'PUT', body: JSON.stringify({ nickname }) });
}

/** The groups the user is in or waits for. Asking for this list is what turns the popular-post signal off. */
export function getMyGroups(): Promise<ApiResponse<{ items: CommunityGroup[] }>> {
  return apiRequest<{ items: CommunityGroup[] }>(`${BASE}/groups/mine`);
}

export function getGroupRequests(): Promise<ApiResponse<{ items: CommunityGroupRequest[] }>> {
  return apiRequest<{ items: CommunityGroupRequest[] }>(`${BASE}/groups/requests`);
}

export function searchGroups(opts: { kind: string | null; q: string; before: number | null }): Promise<ApiResponse<CommunityGroupPage>> {
  return apiRequest<CommunityGroupPage>(paged('/groups', { kind: opts.kind, q: opts.q.trim(), before: opts.before }));
}

export function getGroup(id: number): Promise<ApiResponse<CommunityGroup>> {
  return apiRequest<CommunityGroup>(`${BASE}/groups/${id}`);
}

/**
 * Answers with the group, `membership` among its fields. `409 mc_group_limit` (with `group_id` and
 * `group_name` of the group in the way, except when two joins land together); `403 mc_removed`.
 */
export function joinGroup(id: number): Promise<ApiResponse<CommunityGroup>> {
  return apiRequest<CommunityGroup>(`${BASE}/groups/${id}/join`, { method: 'POST' });
}

export function leaveGroup(id: number): Promise<ApiResponse<CommunityGroup>> {
  return apiRequest<CommunityGroup>(`${BASE}/groups/${id}/leave`, { method: 'POST' });
}

export interface GroupRequestWrite {
  kind: string;
  name: string;
  name_en?: string;
  region?: string;
  intro?: string;
}

export function requestGroup(body: GroupRequestWrite): Promise<ApiResponse<CommunityGroupRequest>> {
  return apiRequest<CommunityGroupRequest>(`${BASE}/groups/requests`, { method: 'POST', body: JSON.stringify(body) });
}

export function getGroupPosts(
  groupId: number,
  opts: { kind: string | null; hot: boolean; q: string; before: number | null }
): Promise<ApiResponse<CommunityPostPage>> {
  return apiRequest<CommunityPostPage>(
    paged(`/groups/${groupId}/posts`, { kind: opts.kind, hot: opts.hot, q: opts.q.trim(), before: opts.before })
  );
}

/** `404` for a post that is gone, or that this user may not see. */
export function getPost(id: number): Promise<ApiResponse<CommunityPostThread>> {
  return apiRequest<CommunityPostThread>(`${BASE}/posts/${id}`);
}

// ── Community: writing (messages.md, Writing a post, A post, Reporting) ─────

export const POST_TEXT_MAX = 2000;
export const POST_PICTURES_MAX = 4;
export const POST_RECORDING_MAX_SECONDS = 60;
/** What the server takes for a recording. An app offers only its own recorder, which produces one of these. */
export const POST_RECORDING_TYPES: readonly string[] = ['audio/webm', 'audio/ogg', 'audio/mpeg'];
export const REPORT_NOTE_MAX = 300;
export const REPORT_REASONS = ['off_topic', 'politics', 'ads', 'dating', 'harassment', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const COMMUNITY_CODE_AGE_REQUIRED = 'mc_age_required';
export const COMMUNITY_CODE_RATE = 'mc_rate_limited';
export const COMMUNITY_CODE_NOT_MEMBER = 'mc_not_member';
export const COMMUNITY_CODE_MINOR_KIND = 'mc_minor_post_kind';

export interface PostWrite {
  kind: string;
  text: string;
  /** Ids of uploaded pictures, or one uploaded recording: never both. */
  images?: string[];
  audio?: string;
}

/** Answers with the post; its `status` says whether others see it yet. */
export function createPost(groupId: number, body: PostWrite): Promise<ApiResponse<CommunityPost>> {
  return apiRequest<CommunityPost>(`${BASE}/groups/${groupId}/posts`, { method: 'POST', body: JSON.stringify(body) });
}

/** The user's own post only. */
export function deletePost(id: number): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/posts/${id}`, { method: 'DELETE' });
}

export type PostMark = 'like' | 'favorite';
/** Like or save, on or off. Doing it twice changes nothing. The answer has `like_count` and the new state. */
export function setPostMark(
  id: number,
  mark: PostMark,
  on: boolean
): Promise<ApiResponse<{ like_count: number; like?: boolean; favorite?: boolean }>> {
  return apiRequest(`${BASE}/posts/${id}/${mark}`, { method: on ? 'POST' : 'DELETE' });
}

/** The posts the user saved and can still read. */
export function getFavorites(before: number | null): Promise<ApiResponse<CommunityPostPage>> {
  return apiRequest<CommunityPostPage>(paged('/favorites', { before }));
}

/** The answer's `status` says whether others see the comment yet. It does not carry `reply_to`. */
export function createComment(
  postId: number,
  body: { text: string; reply_to?: number }
): Promise<ApiResponse<{ id: number; status: string }>> {
  return apiRequest(`${BASE}/posts/${postId}/comments`, { method: 'POST', body: JSON.stringify(body) });
}

export function deleteComment(id: number): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/comments/${id}`, { method: 'DELETE' });
}

/** Once per item. Reporting again changes nothing and answers the same. */
export function reportItem(
  target: 'post' | 'comment',
  id: number,
  body: { reason: ReportReason; note?: string }
): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/${target === 'post' ? 'posts' : 'comments'}/${id}/report`, { method: 'POST', body: JSON.stringify(body) });
}
