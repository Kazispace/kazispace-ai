/**
 * Live Room API (KAZI-1287; kazispace-ui live-room.md, Data). Every call goes through `apiRequest`,
 * like the rest of the radio, so the language headers the audience check reads are sent.
 *
 * Contract: kazispace-ui `interfaces/openapi/client-api.json`, paths under `/api/v1/radio/live`.
 *
 * KAZI-1733 (kazispace-ui D71): on the China site the same screens call the backend's Buddy Dialogue twin,
 * `/api/v1/buddy/*` (KAZI-1734). The backend chooses the AI's wording by the route a session starts on: from
 * here the AI speaks as an AI buddy, not as a host, and the care text has no 「节目」. The twin only renames:
 * `hosts` → `buddies`, `host` → `buddy`, and `radio_*` codes → `buddy_*`. This file puts the radio's names
 * back, so nothing past it knows which of the two answered.
 */
import { apiRequest, type ApiRequestOptions } from '@/lib/api-client';
import { RADIO_CODE_NOT_IN_AUDIENCE, RADIO_CODE_PRO_REQUIRED } from '@/lib/radio/api';
import type { ApiResponse } from '@/types';
import { recordingFileName } from '@/lib/radio/voice';
import type {
  LiveClientEvent,
  LiveClose,
  LiveEventsResult,
  LiveHome,
  LiveSession,
  LiveStartRequest,
  LiveTurn,
  LiveUpgrade,
} from '@/types/radio-live';
import { appendAsrLanguage } from '@/lib/voice/settings';
import { chinaSiteNow } from '@/lib/china-site';

const RADIO_BASE = '/api/v1/radio/live';
const BUDDY_BASE = '/api/v1/buddy';

/** Which twin this tab talks to: Buddy Dialogue's on the China site, Live Room's elsewhere. */
function onBuddy(): boolean {
  return chinaSiteNow();
}

/** A Buddy Dialogue code with the radio's name again: `buddy_not_in_audience` → `radio_not_in_audience`. */
export function radioCodeOf(code: string | undefined): string | undefined {
  return code && code.startsWith('buddy_') ? `radio_${code.slice('buddy_'.length)}` : code;
}

function renamed<T, U>(res: ApiResponse<U>, data?: (d: U) => T): ApiResponse<T> {
  return {
    ...res,
    data: res.data !== undefined && data ? data(res.data) : (res.data as unknown as T),
    errorCode: radioCodeOf(res.errorCode),
  } as ApiResponse<T>;
}

type BuddyKeyed<T> = Omit<T, 'hosts'> & { buddies?: string[] };

/** `GET buddy/home` with the radio's keys: `buddies` → `hosts`, at the top and in each topic. */
export function homeFromBuddy(d: Record<string, unknown>): LiveHome {
  const { buddies, topics, ...rest } = d as { buddies?: unknown; topics?: BuddyKeyed<Record<string, unknown>>[] };
  return {
    ...rest,
    hosts: buddies,
    topics: (topics ?? []).map(({ buddies: b, ...t }) => ({ ...t, hosts: b })),
  } as unknown as LiveHome;
}

/** `POST buddy/sessions`' answer with the radio's key: `buddy` → `host`. */
export function sessionFromBuddy(d: Record<string, unknown>): LiveSession {
  const { buddy, ...rest } = d;
  return { ...rest, host: buddy } as unknown as LiveSession;
}

/** Every call: the twin's path, and the radio's names on the answer. */
async function liveRequest<T>(path: string, init?: ApiRequestOptions, data?: (d: Record<string, unknown>) => T): Promise<ApiResponse<T>> {
  const buddy = onBuddy();
  const res = await apiRequest<unknown>(`${buddy ? BUDDY_BASE : RADIO_BASE}${path}`, init);
  if (!buddy) return res as ApiResponse<T>;
  return renamed<T, Record<string, unknown>>(res as ApiResponse<Record<string, unknown>>, data);
}

/** `403` on `POST live/sessions`: Live Room is not open to this account yet, though the radio is. */
export const LIVE_CODE_REFUSED = 'live_refused';

/**
 * What the Live section makes of `GET live/home` (live-room.md, Who sees it):
 * - `shown`: Live Room is on and every part it needs (`asr`, `tts`, `llm`) is available here;
 * - `hidden`: switched off (`404`), not available in this region, or the radio is not open to the user
 *   (`403`; the radio home itself sends that user to Studio). Nothing says it exists;
 * - `error`: the section cannot be read (network or server error): an inline error with retry.
 */
export type LiveSectionAccess = 'shown' | 'hidden' | 'error';

export function liveSectionAccessOf(res: ApiResponse<LiveHome>): LiveSectionAccess {
  if (res.success && res.data) {
    const a = res.data.availability;
    return a.asr && a.tts && a.llm ? 'shown' : 'hidden';
  }
  if (res.status === 404) return 'hidden';
  if (res.status === 403 && isRadioAudienceCode(res.errorCode)) return 'hidden';
  return 'error';
}

/** The radio's own `403` codes (live-room.md, Data): they follow the radio's rules. */
export function isRadioAudienceCode(code: string | undefined | null): boolean {
  return code === RADIO_CODE_NOT_IN_AUDIENCE || code === RADIO_CODE_PRO_REQUIRED;
}

export function getLiveHome(): Promise<ApiResponse<LiveHome>> {
  return liveRequest<LiveHome>('/home', undefined, homeFromBuddy);
}

/** Agree on the disclaimer: `204`. Per account, on every device. */
export function ackLiveDisclaimer(): Promise<ApiResponse<unknown>> {
  return liveRequest<unknown>('/disclaimer', { method: 'POST' });
}

/** Start a session. A resend with the same `request_id` returns the same session. */
export function startLiveSession(body: LiveStartRequest): Promise<ApiResponse<LiveSession>> {
  const { host, ...rest } = body;
  const sent = onBuddy() ? { ...rest, buddy: host } : body;
  return liveRequest<LiveSession>('/sessions', { method: 'POST', body: JSON.stringify(sent) }, sessionFromBuddy);
}

/**
 * End a session (live-room.md, Ending). Sent as the user leaves and never waited for: `204` for the
 * user's own session every time, `409 live_session_not_found` for an unknown one; the app ignores
 * both. `keepalive` so it still goes out while the page is being closed.
 */
export function sendLiveEnd(sessionId: string): void {
  void liveRequest<unknown>(`/sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    keepalive: true,
  }).catch(() => undefined);
}

const sessionPath = (sessionId: string) => `/sessions/${encodeURIComponent(sessionId)}`;

/**
 * One piece of a recording (live-room.md, Sending a recording): `202` for a piece that is not the last,
 * `200` with the host's answer for the last (`meta` `{"final": true}`). Sending a piece again with the
 * same `turn_id` and `seq` is safe: the last piece sent again returns the same answer.
 */
export function postLiveChunk({
  sessionId,
  turnId,
  seq,
  audio,
  durationMs,
  final,
  mime,
}: {
  sessionId: string;
  turnId: string;
  seq: number;
  audio: Blob;
  durationMs: number;
  final: boolean;
  mime: string;
}): Promise<ApiResponse<LiveTurn | { received: number }>> {
  const form = new FormData();
  form.append('audio', audio, recordingFileName(mime || audio.type));
  form.append('duration_ms', String(Math.max(1, Math.round(durationMs))));
  form.append('meta', JSON.stringify(final ? { final: true } : {}));
  appendAsrLanguage(form); // KAZI-1715: the language chosen in the mic settings (nothing for Auto)
  return liveRequest<LiveTurn | { received: number }>(
    `${sessionPath(sessionId)}/turns/${encodeURIComponent(turnId)}/chunks/${seq}`,
    { method: 'POST', body: form }
  );
}

/** A turn's answer with every line's audio: asked once, when the first line of an answer with `pending` lines starts. */
export function getLiveTurn(sessionId: string, turnId: string): Promise<ApiResponse<LiveTurn>> {
  return liveRequest<LiveTurn>(`${sessionPath(sessionId)}/turns/${encodeURIComponent(turnId)}`);
}

/** The English part: `pending` (ask again after `retry_after_ms`), `ready` or `skipped`. */
export function getLiveUpgrade(sessionId: string): Promise<ApiResponse<LiveUpgrade>> {
  return liveRequest<LiveUpgrade>(`${sessionPath(sessionId)}/upgrade`);
}

/** The closing and the end card. Sending it again returns the same closing. */
export function postLiveClose(sessionId: string): Promise<ApiResponse<LiveClose>> {
  return liveRequest<LiveClose>(`${sessionPath(sessionId)}/close`, { method: 'POST' });
}

/**
 * Playback events (live-room.md, Playback events): 1 to 50 per batch. `keepalive` (not `sendBeacon`, which
 * cannot carry the auth header), because a batch is sent as the user leaves.
 */
export function postLiveEvents(sessionId: string, events: LiveClientEvent[]): Promise<ApiResponse<LiveEventsResult>> {
  return liveRequest<LiveEventsResult>(`${sessionPath(sessionId)}/events`, {
    method: 'POST',
    body: JSON.stringify({ events }),
    keepalive: true,
  });
}
