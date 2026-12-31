/**
 * Scenario English API (KAZI-1502; kazispace-ui scenario-english.md, Data). Every call goes through
 * `apiRequest`, so the language headers the server's audience check reads are sent.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json`, paths under `/api/v1/scenario`.
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import { recordingFileName } from '@/lib/radio/voice';
import type {
  ScenarioAgeGate,
  ScenarioClientEvent,
  ScenarioClosing,
  ScenarioCustomCardResponse,
  ScenarioCustomDraft,
  ScenarioCustomDraftRequest,
  ScenarioCustomScenes,
  ScenarioEndReason,
  ScenarioHome,
  ScenarioProgress,
  ScenarioRecords,
  ScenarioReview,
  ScenarioSession,
  ScenarioStartRequest,
  ScenarioTurn,
} from '@/types/scenario';
import { appendAsrLanguage } from '@/lib/voice/settings';

const BASE = '/api/v1/scenario';

/** `403`: the app language is not Chinese, or the user is not on the paid plan. */
export const SCENARIO_CODE_REFUSED = 'scenario_refused';
/** `403`: the account has no birth year and month, or the user is under 14 (Age rules, KAZI-1583). */
export const SCENARIO_CODE_AGE_REQUIRED = 'scenario_age_required';
/** `403` on starting a scene or sending a recording: a user aged 14 to 17, in rest hours. */
export const SCENARIO_CODE_REST_TIME = 'scenario_rest_time';
/** `403`, the same two endpoints: today's practice time is used up. */
export const SCENARIO_CODE_DAILY_TIME_USED = 'scenario_daily_time_used';
export const SCENARIO_CODE_DISCLAIMER = 'disclaimer_required';
export const SCENARIO_CODE_LIMIT = 'scenario_limit';
export const SCENARIO_CODE_CARD_UNKNOWN = 'scenario_card_unknown';

/**
 * What the Scenes destination makes of `GET scenario/home` (scenario-english.md, Who sees it):
 * - `shown`: on, open to this user, and every part it needs (`asr`, `tts`, `llm`) is available here;
 * - `placeholder`: switched off (`404`) or not open to this user (`403 scenario_refused`): the destination
 *   keeps `studio.comingSoon`, nothing to tap;
 * - `unavailable`: on and open, but not available in this region: `scenes.unavailable` in place of the list;
 * - `error`: the list cannot be read (network or server error): an inline error with retry;
 * - `age_required`: `403 scenario_age_required`: the server's message in place of the list, with one action
 *   that opens Me (Age rules).
 */
export type ScenesAccess = 'shown' | 'placeholder' | 'unavailable' | 'error' | 'age_required';

/** The 14-to-17 pause a `403` on starting a scene or sending a recording names, or `null` for any other answer. */
export function scenarioPauseOf(res: ApiResponse<unknown>): ScenarioAgeGate | null {
  if (res.status !== 403) return null;
  if (res.errorCode === SCENARIO_CODE_REST_TIME) return 'night';
  if (res.errorCode === SCENARIO_CODE_DAILY_TIME_USED) return 'daily_cap';
  return null;
}

export function scenesAccessOf(res: ApiResponse<ScenarioHome>): ScenesAccess {
  if (res.success && res.data) {
    const a = res.data.availability;
    return a.asr && a.tts && a.llm ? 'shown' : 'unavailable';
  }
  // "Off" is `404 {"detail": "Not Found"}`; Scenario English never answers 404 with a code of its own.
  if (res.status === 404) return 'placeholder';
  if (res.status === 403 && res.errorCode === SCENARIO_CODE_REFUSED) return 'placeholder';
  if (res.status === 403 && res.errorCode === SCENARIO_CODE_AGE_REQUIRED) return 'age_required';
  return 'error';
}

export function getScenarioHome(): Promise<ApiResponse<ScenarioHome>> {
  return apiRequest<ScenarioHome>(`${BASE}/home`);
}

/** Agree on the disclaimer: `204`. Per account, on every device. */
export function ackScenarioDisclaimer(): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/disclaimer`, { method: 'POST' });
}

/** Start a scene. A resend with the same `request_id` returns the same scene. */
export function startScenario(body: ScenarioStartRequest): Promise<ApiResponse<ScenarioSession>> {
  return apiRequest<ScenarioSession>(`${BASE}/sessions`, { method: 'POST', body: JSON.stringify(body) });
}

/**
 * End a scene as the user leaves (scenario-english.md, Ending): sent and never waited for. `keepalive` so
 * it still goes out while the page is being closed. Sending the same reason again returns the same answer;
 * `409` for a scene that is already over or unknown is ignored.
 */
export function sendScenarioEnd(sessionId: string, reason: ScenarioEndReason = 'user_end'): void {
  void apiRequest<unknown>(`${BASE}/sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
    keepalive: true,
  }).catch(() => undefined);
}

export const SCENARIO_CODE_CHUNKS_MISSING = 'scenario_chunks_missing';
export const SCENARIO_CODE_ENDED = 'scenario_session_ended';
export const SCENARIO_CODE_NOT_FOUND = 'scenario_session_not_found';
export const SCENARIO_CODE_NOT_DONE = 'scenario_not_done';
export const SCENARIO_CODE_NO_CLOSING = 'scenario_no_closing';
export const SCENARIO_CODE_NO_REVIEW = 'scenario_no_review';

const sessionPath = (sessionId: string) => `${BASE}/sessions/${encodeURIComponent(sessionId)}`;

/**
 * One piece of a recording (scenario-english.md, Sending a recording): `202` for a piece that is not the
 * last, `200` with the role's answer for the last (`meta` `{"final": true}`). Sending a piece again with the
 * same `turn_id` and `seq` is safe: the last piece sent again returns the same answer.
 *
 * KAZI-1838, hands-free talk: a piece sent with `auto` (`meta` `{"auto": true}`) is answered `202` while the user
 * has not finished the turn, and `200` with the role's answer once they have.
 */
export function postScenarioChunk({
  sessionId,
  turnId,
  seq,
  audio,
  durationMs,
  final,
  mime,
  auto = false,
}: {
  sessionId: string;
  turnId: string;
  seq: number;
  audio: Blob;
  durationMs: number;
  final: boolean;
  mime: string;
  auto?: boolean;
}): Promise<ApiResponse<ScenarioTurn | { received: number }>> {
  const form = new FormData();
  form.append('audio', audio, recordingFileName(mime || audio.type));
  form.append('duration_ms', String(Math.max(1, Math.round(durationMs))));
  form.append('meta', JSON.stringify(final ? { final: true } : auto ? { auto: true } : {}));
  appendAsrLanguage(form); // KAZI-1715: the language chosen in the mic settings (nothing for Auto)
  return apiRequest<ScenarioTurn | { received: number }>(
    `${sessionPath(sessionId)}/turns/${encodeURIComponent(turnId)}/chunks/${seq}`,
    { method: 'POST', body: form }
  );
}

/** A turn's answer with every line's audio: asked once, for an answer that has `pending` lines. */
export function getScenarioTurn(sessionId: string, turnId: string): Promise<ApiResponse<ScenarioTurn>> {
  return apiRequest<ScenarioTurn>(`${sessionPath(sessionId)}/turns/${encodeURIComponent(turnId)}`);
}

/** Which goals are done, and whether to offer "end now" (`task_done`). */
export function getScenarioProgress(sessionId: string): Promise<ApiResponse<ScenarioProgress>> {
  return apiRequest<ScenarioProgress>(`${sessionPath(sessionId)}/progress`);
}

/**
 * End a scene and wait for the answer: "End now" on the task done card (`done_end`, whose answer carries the
 * closing line). Leaving uses `sendScenarioEnd`, which is not waited for.
 */
export function postScenarioEnd(sessionId: string, reason: ScenarioEndReason): Promise<ApiResponse<ScenarioClosing>> {
  return apiRequest<ScenarioClosing>(`${sessionPath(sessionId)}/end`, { method: 'POST', body: JSON.stringify({ reason }) });
}

/** The closing line after a `final` answer: `pending` (ask again after `retry_after_ms`) or `ready`. */
export function getScenarioClosing(sessionId: string): Promise<ApiResponse<ScenarioClosing>> {
  return apiRequest<ScenarioClosing>(`${sessionPath(sessionId)}/closing`);
}

/** The review: `pending` (ask again after `retry_after_ms`), `ready` or `failed`. */
export function getScenarioReview(sessionId: string): Promise<ApiResponse<ScenarioReview>> {
  return apiRequest<ScenarioReview>(`${sessionPath(sessionId)}/review`);
}

/**
 * Events (scenario-english.md, Events): 1 to 50 per batch; nothing but an id, a kind and, for
 * `scenario_done_choice`, the choice. `keepalive`, because a batch may be sent as the user leaves.
 */
export function postScenarioEvents(sessionId: string, events: ScenarioClientEvent[]): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${sessionPath(sessionId)}/events`, {
    method: 'POST',
    body: JSON.stringify({ events }),
    keepalive: true,
  });
}

/** My memory 0.3 (KAZI-1800), What you've practised: only the newest record (`limit=1`). */
export function getLatestScenarioRecord(): Promise<ApiResponse<ScenarioRecords>> {
  return apiRequest<ScenarioRecords>(`${BASE}/records?limit=1`);
}

/** The practice records, newest first; `before` is the last answer's `next_before` (older ones). */
export function getScenarioRecords(before?: string | null): Promise<ApiResponse<ScenarioRecords>> {
  const qs = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiRequest<ScenarioRecords>(`${BASE}/records${qs}`);
}

/**
 * Clear practice records: `204` whether or not there was anything to delete. Every scene, review and record
 * of the account; it cannot be undone. This endpoint answers while Scenario English is switched off too, and
 * needs only a signed-in user (scenario-english.md, Practice records: Clearing).
 */
export function deleteScenarioRecords(): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/records`, { method: 'DELETE' });
}

/** Custom scenes (scenario-english.md 0.11, Custom scenes; KAZI-1582). */
export const SCENARIO_CODE_CUSTOM_OFF = 'scenario_custom_off';
export const SCENARIO_CODE_CUSTOM_LIMIT = 'scenario_custom_limit';
export const SCENARIO_CODE_CUSTOM_FAILED = 'scenario_custom_failed';

/** A custom scene's key starts with this; only such a card can be deleted. */
export function isCustomSceneKey(key: string): boolean {
  return key.startsWith('cu_');
}

/** The settings to make a scene in, each with what to pick from, and the levels. */
export function getScenarioCustomScenes(): Promise<ApiResponse<ScenarioCustomScenes>> {
  return apiRequest<ScenarioCustomScenes>(`${BASE}/custom/scenes`);
}

/** A draft: the scene's titles, who is who and four tasks to tick. One request, usually a few seconds. */
export function postScenarioCustomDraft(body: ScenarioCustomDraftRequest): Promise<ApiResponse<ScenarioCustomDraft>> {
  return apiRequest<ScenarioCustomDraft>(`${BASE}/custom/drafts`, { method: 'POST', body: JSON.stringify(body) });
}

/** The card from a draft and the ticked tasks. The same ticks again return the same card. */
export function postScenarioCustomCard(draftId: string, tasks: number[]): Promise<ApiResponse<ScenarioCustomCardResponse>> {
  return apiRequest<ScenarioCustomCardResponse>(`${BASE}/custom/cards`, {
    method: 'POST',
    body: JSON.stringify({ draft_id: draftId, tasks }),
  });
}

/** Delete a custom scene: `204` whether or not it was there. Past practice stays in the records. */
export function deleteScenarioCustomCard(cardKey: string): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/custom/cards/${encodeURIComponent(cardKey)}`, { method: 'DELETE' });
}
