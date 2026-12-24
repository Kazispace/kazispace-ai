/**
 * Easy Listening API (KAZI-1737; kazispace-ui easy-listening.md, Data). Every call goes through
 * `apiRequest`, so the language headers the server's audience check reads are sent.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json`, paths under `/api/v1/fun-listening`.
 * A client tells the answers apart by `error_code`, never by the status alone: `404` with no code is
 * "switched off", `409 fl_item_not_found` is "this practice is gone", `409 fl_attempt_in_progress` is
 * "still being finished".
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import type {
  FunListeningAttemptResult,
  FunListeningBand,
  FunListeningBlankAnswer,
  FunListeningBlankCheck,
  FunListeningChoice,
  FunListeningEvent,
  FunListeningHistory,
  FunListeningHome,
  FunListeningItemDetail,
  FunListeningItems,
  FunListeningPracticeKind,
  FunListeningRecommended,
  FunListeningStats,
  FunListeningVocabList,
  FunListeningVocabRow,
} from '@/types/fun-listening';

const BASE = '/api/v1/fun-listening';

/** `403`: the app language is not Chinese or English. */
export const FL_CODE_NOT_IN_AUDIENCE = 'fl_not_in_audience';
/** `403`: no paid plan. */
export const FL_CODE_PAID_REQUIRED = 'fl_paid_required';
/** `403`: no birth year and month, or under 14; the answer's `message` is shown as it is. */
export const FL_CODE_AGE_REQUIRED = 'fl_age_required';
/** `403` on opening a practice, checking or playing: 14 to 17, in rest hours. */
export const FL_CODE_REST_TIME = 'fl_rest_time';
/** `403`, the same: 14 to 17, today's practice time is used up. */
export const FL_CODE_DAILY_TIME_USED = 'fl_daily_time_used';
/** `409`: the practice is no longer available. */
export const FL_CODE_ITEM_NOT_FOUND = 'fl_item_not_found';
/** `409`: the first try with this attempt id is still being worked on. */
export const FL_CODE_ATTEMPT_IN_PROGRESS = 'fl_attempt_in_progress';
/** `409`: the attempt id was used for something else (a fault in the app). */
export const FL_CODE_ATTEMPT_ID_CONFLICT = 'fl_attempt_id_conflict';
/** `422`: not every question or blank was answered. */
export const FL_CODE_ANSWERS_INCOMPLETE = 'fl_answers_incomplete';
/** `409`: the word list is full. */
export const FL_CODE_VOCAB_FULL = 'fl_vocab_full';
/** `422`: a kind the list does not know (an app bug). */
export const FL_CODE_INVALID_KIND = 'fl_invalid_kind';
/** `422`: the attempt id is not a lower-case UUID (an app fault: one new id, sent once more). */
export const FL_CODE_ATTEMPT_ID_INVALID = 'fl_attempt_id_invalid';
/** `422`: answers sent to the wrong endpoint for the item's kind (an app bug: logged, the region error). */
export const FL_CODE_WRONG_KIND = 'fl_wrong_kind';

/**
 * What a practice tab makes of `GET home` (easy-listening.md, Who sees it):
 * - `open`: the tabs list practice;
 * - `off`: switched off (`404` with no code) or `403 fl_not_in_audience`: `studio.comingSoon`, nothing to tap;
 * - `plan`: `403 fl_paid_required`: the plan line and one button to the plan page;
 * - `age`: `403 fl_age_required`: the answer's `message`, nothing else;
 * - `error`: no network or a server error: the one-region error with retry.
 *
 * `401` is not here: the app's sign-in prompt handles it everywhere.
 */
export type FunListeningAccess = 'open' | 'off' | 'plan' | 'age' | 'error';

export function funListeningAccessOf(res: ApiResponse<unknown>): FunListeningAccess {
  if (res.success) return 'open';
  if (isFunListeningOff(res)) return 'off';
  if (res.status === 403 && res.errorCode === FL_CODE_NOT_IN_AUDIENCE) return 'off';
  if (res.status === 403 && res.errorCode === FL_CODE_PAID_REQUIRED) return 'plan';
  if (res.status === 403 && res.errorCode === FL_CODE_AGE_REQUIRED) return 'age';
  return 'error';
}

/**
 * True for the `404` that means "switched off" (the international site then opens Radio).
 * The server's "off" is `404 {"detail": "Not Found"}`, which `apiRequest` relabels
 * `REGION_ACCOUNT_NOT_FOUND`; the codes Easy Listening sends itself all start with `fl_`
 * (`fl_item_not_found`), so a 404 without one of them is off.
 */
export function isFunListeningOff(res: ApiResponse<unknown>): boolean {
  return !res.success && res.status === 404 && !(res.errorCode ?? '').startsWith('fl_');
}

/** The 14-to-17 pause a `403` names, or null for any other answer. */
export function funListeningPauseOf(res: ApiResponse<unknown>): 'night' | 'daily_cap' | null {
  if (res.status !== 403) return null;
  if (res.errorCode === FL_CODE_REST_TIME) return 'night';
  if (res.errorCode === FL_CODE_DAILY_TIME_USED) return 'daily_cap';
  return null;
}

/** An item id contains a slash (`2026-12-23/sd-01`): sent as listed, each part encoded on its own. */
export function itemPath(itemId: string): string {
  return itemId.split('/').map(encodeURIComponent).join('/');
}

function query(params: Record<string, string | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export function getFunListeningHome(): Promise<ApiResponse<FunListeningHome>> {
  return apiRequest<FunListeningHome>(`${BASE}/home`);
}

export function getFunListeningRecommended(band: FunListeningBand | null): Promise<ApiResponse<FunListeningRecommended>> {
  return apiRequest<FunListeningRecommended>(`${BASE}/recommended${query({ band })}`);
}

export function getFunListeningItems(params: {
  kind?: FunListeningPracticeKind | null;
  band?: FunListeningBand | null;
  cursor?: string | null;
}): Promise<ApiResponse<FunListeningItems>> {
  return apiRequest<FunListeningItems>(`${BASE}/items${query(params)}`);
}

export function getFunListeningItem(itemId: string, band: string | null): Promise<ApiResponse<FunListeningItemDetail>> {
  return apiRequest<FunListeningItemDetail>(`${BASE}/items/${itemPath(itemId)}${query({ band })}`);
}

export function postFunListeningAttempt(
  itemId: string,
  body: { attempt_id: string; band?: string | null; answers: FunListeningChoice[] }
): Promise<ApiResponse<FunListeningAttemptResult>> {
  return apiRequest<FunListeningAttemptResult>(`${BASE}/items/${itemPath(itemId)}/attempts`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** A dictation's blanks: no `band` (a dictation has one level). */
export function postFunListeningDictation(
  itemId: string,
  body: { attempt_id: string; answers: FunListeningBlankAnswer[] }
): Promise<ApiResponse<FunListeningAttemptResult>> {
  return apiRequest<FunListeningAttemptResult>(`${BASE}/items/${itemPath(itemId)}/dictation`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** One dictation blank checked while answering: free, nothing stored, never the answer. */
export function postFunListeningDictationCheck(
  itemId: string,
  body: { blank: number; text: string }
): Promise<ApiResponse<FunListeningBlankCheck>> {
  return apiRequest<FunListeningBlankCheck>(`${BASE}/items/${itemPath(itemId)}/dictation/check`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** Listening events; `keepalive` so the last `progress` survives the page closing. */
export function postFunListeningEvent(event: FunListeningEvent): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/events`, { method: 'POST', body: JSON.stringify(event), keepalive: true });
}

export function getFunListeningHistory(cursor: string | null): Promise<ApiResponse<FunListeningHistory>> {
  return apiRequest<FunListeningHistory>(`${BASE}/history${query({ cursor })}`);
}

/** Clearing from Me: `204`, also when there was nothing; only a signed-in user is needed. */
export function deleteFunListeningHistory(): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/history`, { method: 'DELETE' });
}

export function getFunListeningStats(): Promise<ApiResponse<FunListeningStats>> {
  return apiRequest<FunListeningStats>(`${BASE}/me/stats`);
}

export function getFunListeningVocab(cursor: string | null): Promise<ApiResponse<FunListeningVocabList>> {
  return apiRequest<FunListeningVocabList>(`${BASE}/vocab${query({ cursor })}`);
}

/** `201` for a new word, `200` with the same row when it is already there, `409 fl_vocab_full` when full. */
export function postFunListeningVocab(body: { item_id: string; term: string }): Promise<ApiResponse<FunListeningVocabRow>> {
  return apiRequest<FunListeningVocabRow>(`${BASE}/vocab`, { method: 'POST', body: JSON.stringify(body) });
}

export function deleteFunListeningVocab(vocabId: number): Promise<ApiResponse<unknown>> {
  return apiRequest<unknown>(`${BASE}/vocab/${vocabId}`, { method: 'DELETE' });
}
