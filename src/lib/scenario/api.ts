/**
 * Scenario English API (KAZI-1502; kazispace-ui scenario-english.md, Data). Every call goes through
 * `apiRequest`, so the language headers the server's audience check reads are sent.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json`, paths under `/api/v1/scenario`.
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';
import type { ScenarioEndReason, ScenarioHome, ScenarioSession, ScenarioStartRequest } from '@/types/scenario';

const BASE = '/api/v1/scenario';

/** `403`: the app language is not Chinese, or the user is not on the paid plan. */
export const SCENARIO_CODE_REFUSED = 'scenario_refused';
export const SCENARIO_CODE_DISCLAIMER = 'disclaimer_required';
export const SCENARIO_CODE_LIMIT = 'scenario_limit';
export const SCENARIO_CODE_CARD_UNKNOWN = 'scenario_card_unknown';

/**
 * What the Scenes destination makes of `GET scenario/home` (scenario-english.md, Who sees it):
 * - `shown`: on, open to this user, and every part it needs (`asr`, `tts`, `llm`) is available here;
 * - `placeholder`: switched off (`404`) or not open to this user (`403 scenario_refused`): the destination
 *   keeps `studio.comingSoon`, nothing to tap;
 * - `unavailable`: on and open, but not available in this region: `scenes.unavailable` in place of the list;
 * - `error`: the list cannot be read (network or server error): an inline error with retry.
 */
export type ScenesAccess = 'shown' | 'placeholder' | 'unavailable' | 'error';

export function scenesAccessOf(res: ApiResponse<ScenarioHome>): ScenesAccess {
  if (res.success && res.data) {
    const a = res.data.availability;
    return a.asr && a.tts && a.llm ? 'shown' : 'unavailable';
  }
  // "Off" is `404 {"detail": "Not Found"}`; Scenario English never answers 404 with a code of its own.
  if (res.status === 404) return 'placeholder';
  if (res.status === 403 && res.errorCode === SCENARIO_CODE_REFUSED) return 'placeholder';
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
