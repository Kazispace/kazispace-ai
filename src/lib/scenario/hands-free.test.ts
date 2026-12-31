import { describe, expect, it } from 'vitest';

import { pieceMaxMs } from '@/lib/radio/live-recording';
import {
  HANDS_FREE_MIN_PIECE_MS,
  HANDS_FREE_QUIET_MS,
  HANDS_FREE_STANDBY_MS,
  handsFreeLastPiece,
  handsFreeStep,
} from '@/lib/scenario/hands-free';

const limits = { record_max_ms: 72_000, chunk_max_ms: 5_000, chunks_max: 20, hands_free: true };

describe('KAZI-1838 hands-free pieces', () => {
  it('sends nothing while the user is silent: the piece is dropped and started again', () => {
    expect(handsFreeStep({ spoke: false, pieceMs: HANDS_FREE_STANDBY_MS - 1, quietMs: 1_900, limits })).toBe('keep');
    expect(handsFreeStep({ spoke: false, pieceMs: HANDS_FREE_STANDBY_MS, quietMs: 2_000, limits })).toBe('discard');
    expect(handsFreeStep({ spoke: false, pieceMs: 60_000, quietMs: 60_000, limits })).toBe('discard');
  });

  it('cuts a piece at a pause after speech, never before the pause is long enough', () => {
    expect(handsFreeStep({ spoke: true, pieceMs: 2_500, quietMs: null, limits })).toBe('keep');
    expect(handsFreeStep({ spoke: true, pieceMs: 2_500, quietMs: HANDS_FREE_QUIET_MS - 1, limits })).toBe('keep');
    expect(handsFreeStep({ spoke: true, pieceMs: 2_500, quietMs: HANDS_FREE_QUIET_MS, limits })).toBe('cut');
  });

  it('never cuts a piece too short to transcribe', () => {
    expect(handsFreeStep({ spoke: true, pieceMs: HANDS_FREE_MIN_PIECE_MS - 1, quietMs: 5_000, limits })).toBe('keep');
    expect(handsFreeStep({ spoke: true, pieceMs: HANDS_FREE_MIN_PIECE_MS, quietMs: 5_000, limits })).toBe('cut');
  });

  it('cuts speech with no pause at the longest piece the server takes', () => {
    expect(handsFreeStep({ spoke: true, pieceMs: pieceMaxMs(limits) - 1, quietMs: null, limits })).toBe('keep');
    expect(handsFreeStep({ spoke: true, pieceMs: pieceMaxMs(limits), quietMs: null, limits })).toBe('cut');
  });

  it('makes the piece the last one when there is no room for another', () => {
    expect(handsFreeLastPiece({ seq: 1, sentMs: 0, pieceMs: 3_000, limits })).toBe(false);
    expect(handsFreeLastPiece({ seq: 20, sentMs: 10_000, pieceMs: 3_000, limits })).toBe(true);
    expect(handsFreeLastPiece({ seq: 5, sentMs: 66_000, pieceMs: 3_000, limits })).toBe(true);
  });
});
