/**
 * Mystery cases API (KAZI-1705): pre-written branching cases, played sentence by sentence.
 *
 * - `GET /api/v1/radio/home` carries `case_series` (`null` or empty ⇒ no section on the radio home).
 * - `GET /api/v1/radio/cases/{case_id}?level=` answers the whole case graph at one level.
 * - `PUT /api/v1/radio/cases/{case_id}/progress` records the node the listener has entered.
 *
 * Errors use the radio's body `{"detail": {"error_code", "message"}}`: `404 case_not_found`,
 * `409 case_unavailable` (this level has no complete audio), `422 invalid_request`.
 */
import { apiRequest } from '@/lib/api-client';
import type { ApiResponse } from '@/types';

const BASE = '/api/v1/radio/cases';

export const CASE_CODE_NOT_FOUND = 'case_not_found';
export const CASE_CODE_UNAVAILABLE = 'case_unavailable';

/** How a case ended for the listener: the wrong person, the right person without the method, or solved. */
export type RadioCaseEnding = 'wrong' | 'half' | 'solved';
export type RadioCaseNodeType = 'scene' | 'choice' | 'accuse' | 'reveal';
export type RadioCaseSpeaker = 'narrator' | 'commentator' | 'character';

/** A case on the radio home. */
export interface RadioCaseSummary {
  case_id: string;
  episode: number;
  title: string;
  /** The levels the case can be played at, e.g. `["A1", "A2", "B1"]`. */
  levels: string[];
  /** The level this listener gets when none is asked for. */
  level: string;
  /** The ending the listener last reached; `null` when none yet. */
  outcome: RadioCaseEnding | null;
  /** There is progress and it has not reached an ending. */
  in_progress: boolean;
}

export interface RadioCaseSeries {
  series_id: string;
  title: string;
  /** The series' cover image, shown on each of its cases; `null` or missing ⇒ the story fallback cover. */
  cover_url?: string | null;
  cases: RadioCaseSummary[];
}

export interface RadioCaseLine {
  /** Numbered from 1 in node order within one level; unique in the case. */
  seq: number;
  speaker: RadioCaseSpeaker;
  /** The character's name; `null` for the narrator. */
  name: string | null;
  lang: string;
  text: string;
  /** `null` ⇒ no voice: the line is shown for a reading pause. */
  audio_url: string | null;
  duration_ms: number | null;
  /** The wait after the line, in the sentence player's terms (divided by the speed, capped there). */
  pause_ms: number | null;
}

export interface RadioCaseChoice {
  choice_id: string;
  label: string;
  goto: string;
}

export interface RadioCaseNode {
  node_id: string;
  type: RadioCaseNodeType;
  lines: RadioCaseLine[];
  /** `scene`: the node that follows. */
  next: string | null;
  /** `choice` / `accuse`: what the listener picks from. */
  choices: RadioCaseChoice[] | null;
  /** `reveal`: how the case ended. */
  ending: RadioCaseEnding | null;
}

export interface RadioCaseResume {
  node_id: string;
  /** The nodes entered so far, in order, ending with `node_id`. */
  path: string[];
}

export interface RadioCase {
  case_id: string;
  series_id: string;
  series_title: string;
  episode: number;
  title: string;
  levels: string[];
  level: string;
  script_checksum: string;
  /** The speed this level starts at. */
  rate: number;
  /** The first node. */
  start: string;
  nodes: RadioCaseNode[];
  /** Only when the stored progress is at this level and of this text. */
  resume: RadioCaseResume | null;
}

export interface RadioCaseProgress {
  level: string;
  node_id: string;
  path: string[];
  outcome: RadioCaseEnding | null;
  updated_at: string;
}

export interface RadioCaseProgressResponse {
  /** False when the write was not newer than the stored one, or was for another text. */
  applied: boolean;
  progress: RadioCaseProgress | null;
}

const one = (caseId: string) => `${BASE}/${encodeURIComponent(caseId)}`;

/**
 * `level` omitted ⇒ the level of the listener's progress, else the case's level nearest the listener.
 * A level the case does not have is `422`.
 */
export function getRadioCase(caseId: string, level?: string | null): Promise<ApiResponse<RadioCase>> {
  const qs = level ? `?${new URLSearchParams({ level }).toString()}` : '';
  return apiRequest<RadioCase>(`${one(caseId)}${qs}`);
}

/**
 * The node the listener has just entered. `path` is every node entered so far, this one last; starting over
 * is `nodeId = start`, `path = [start]`. `at` is the client's clock: a write that is not newer than the stored
 * one changes nothing (`applied: false`), and so does one whose `scriptChecksum` is not the current text's.
 */
export function putRadioCaseProgress(
  caseId: string,
  p: { level: string; scriptChecksum: string; nodeId: string; path: string[]; at?: Date }
): Promise<ApiResponse<RadioCaseProgressResponse>> {
  return apiRequest<RadioCaseProgressResponse>(`${one(caseId)}/progress`, {
    method: 'PUT',
    body: JSON.stringify({
      level: p.level,
      script_checksum: p.scriptChecksum,
      node_id: p.nodeId,
      path: p.path,
      at: (p.at ?? new Date()).toISOString(),
    }),
    // The listener may leave right after entering a node: the page may be gone before the answer.
    keepalive: true,
  });
}
