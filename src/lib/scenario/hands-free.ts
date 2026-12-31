/**
 * Scenario English hands-free talk (KAZI-1838; kazispace-ui scenario-english.md, Hands-free talk).
 *
 * The microphone opens by itself after the role's lines; the app sends each stretch of speech as a piece marked
 * `auto`, and the server says when the turn is finished. A pause only cuts a piece: it never ends the turn.
 * Pure helpers, so the rules can be tested without a microphone.
 */
import { pieceMaxMs } from '@/lib/radio/live-recording';
import type { ScenarioLimits } from '@/types/scenario';

/** A pause this long after speech ends a piece (not the turn). */
export const HANDS_FREE_QUIET_MS = 800;
/** A piece with speech is never cut at a pause before it is this long: shorter pieces cannot be transcribed. */
export const HANDS_FREE_MIN_PIECE_MS = 1_500;
/** With no speech yet, what was recorded is dropped this often, so a piece never starts with long silence. */
export const HANDS_FREE_STANDBY_MS = 2_000;
/** The microphone opens this long after the role's last line ends. */
export const HANDS_FREE_OPEN_DELAY_MS = 300;

export type HandsFreeStep = 'keep' | 'discard' | 'cut';

/**
 * What to do with the piece being recorded:
 * - no speech in it yet: `discard` it every `HANDS_FREE_STANDBY_MS` (nothing is sent while the user is silent);
 * - speech, then a pause of `HANDS_FREE_QUIET_MS`: `cut` it (sent as an `auto` piece);
 * - speech with no pause: `cut` at the longest piece the server takes.
 */
export function handsFreeStep({
  spoke,
  pieceMs,
  quietMs,
  limits,
}: {
  spoke: boolean;
  pieceMs: number;
  /** How long it has been quiet, or `null` while there is sound. */
  quietMs: number | null;
  limits: ScenarioLimits;
}): HandsFreeStep {
  if (!spoke) return pieceMs >= HANDS_FREE_STANDBY_MS ? 'discard' : 'keep';
  if (pieceMs >= pieceMaxMs(limits)) return 'cut';
  return quietMs !== null && quietMs >= HANDS_FREE_QUIET_MS && pieceMs >= HANDS_FREE_MIN_PIECE_MS ? 'cut' : 'keep';
}

/** Whether the piece about to be cut must be the last one: no room for another piece or for more recording. */
export function handsFreeLastPiece({ seq, sentMs, pieceMs, limits }: { seq: number; sentMs: number; pieceMs: number; limits: ScenarioLimits }): boolean {
  return seq >= limits.chunks_max || sentMs + pieceMs + pieceMaxMs(limits) > limits.record_max_ms;
}

const PREF_KEY = 'kazi.scenes.handsFree';

/** The user's choice on this device; off until they turn the switch on. */
export function handsFreePreferred(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setHandsFreePreferred(on: boolean): void {
  try {
    window.localStorage.setItem(PREF_KEY, on ? '1' : '0');
  } catch {
    // Storage blocked (a private window): the choice lasts for this page only.
  }
}
