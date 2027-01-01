/**
 * Sending one recording in pieces (KAZI-1287; kazispace-ui live-room.md, Sending a recording).
 *
 * - A piece that is not the last is sent as soon as it is cut, while the user is still talking.
 * - A piece that failed on the network is sent again with the same `turn_id` and `seq`.
 * - The last piece waits for the earlier ones, so the server has them all. `422 live_chunks_missing`
 *   (an earlier piece has not arrived) sends the missing pieces again, then the last piece again.
 *   Sending the last piece again never makes the host answer twice.
 */
import { postLiveChunk } from '@/lib/radio/live-api';
import type { ApiResponse } from '@/types';
import type { LiveTurn } from '@/types/radio-live';

/** Network failures are sent again after 1 s, 2 s, then 4 s; a 4th failure is reported. */
export const LIVE_PIECE_RETRY_MS = [1_000, 2_000, 4_000] as const;
/** Rounds of "send the missing pieces, then the last one again" after `422 live_chunks_missing`. */
export const LIVE_MISSING_ROUNDS = 2;

type ChunkResponse<T> = ApiResponse<T | { received: number }>;
/** One piece of a recording, posted. Live Room's by default; Scenario English passes its own (KAZI-1502). */
export type PostChunk<T> = (piece: {
  sessionId: string;
  turnId: string;
  seq: number;
  audio: Blob;
  durationMs: number;
  final: boolean;
  mime: string;
  /** KAZI-1838, Scenario English hands-free talk: the server may end the turn on this piece. */
  auto?: boolean;
}) => Promise<ChunkResponse<T>>;
/** `422` with this code: an earlier piece has not arrived yet. */
export const LIVE_CHUNKS_MISSING = 'live_chunks_missing';

interface Piece<T> {
  seq: number;
  audio: Blob;
  durationMs: number;
  sending: Promise<ChunkResponse<T>>;
  ok: boolean;
  /** KAZI-1845: sent with `auto` and not answered yet; the server may take seconds to read it for "finished?". */
  checking?: boolean;
}

const isNetwork = (r: ApiResponse<unknown>) => !r.success && r.errorCode === 'NETWORK_ERROR';
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class LiveTurnUpload<T = LiveTurn> {
  readonly sessionId: string;
  readonly turnId: string;
  private readonly mime: string;
  private readonly post: PostChunk<T>;
  private readonly missingCode: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly pieces = new Map<number, Piece<T>>();
  private stopped = false;
  /** KAZI-1845: Done was tapped (the last piece is on its way). Nothing waits for an end-of-turn check any more. */
  finishing = false;
  private finishNow: () => void = () => undefined;
  private readonly finishSignal = new Promise<void>((resolve) => {
    this.finishNow = resolve;
  });

  constructor({
    sessionId,
    turnId,
    mime,
    post = postLiveChunk as unknown as PostChunk<T>,
    sleep = defaultSleep,
    missingCode = LIVE_CHUNKS_MISSING,
  }: {
    sessionId: string;
    turnId: string;
    mime: string;
    post?: PostChunk<T>;
    sleep?: (ms: number) => Promise<void>;
    /** The `422` code for "an earlier piece has not arrived" (Scenario English: `scenario_chunks_missing`). */
    missingCode?: string;
  }) {
    this.sessionId = sessionId;
    this.turnId = turnId;
    this.mime = mime;
    this.post = post;
    this.missingCode = missingCode;
    this.sleep = sleep;
  }

  /** The session ended (the user left, or an answer ended it): nothing more is sent. */
  stop(): void {
    this.stopped = true;
  }

  private async send(seq: number, audio: Blob, durationMs: number, final: boolean, auto = false): Promise<ChunkResponse<T>> {
    const extra = auto ? { auto: true } : {};
    let res = await this.post({ sessionId: this.sessionId, turnId: this.turnId, seq, audio, durationMs, final, mime: this.mime, ...extra });
    for (const wait of LIVE_PIECE_RETRY_MS) {
      if (!isNetwork(res) || this.stopped) break;
      await this.sleep(wait);
      if (this.stopped) break;
      res = await this.post({ sessionId: this.sessionId, turnId: this.turnId, seq, audio, durationMs, final, mime: this.mime, ...extra });
    }
    return res;
  }

  private start(seq: number, audio: Blob, durationMs: number, auto = false): Piece<T> {
    const piece: Piece<T> = { seq, audio, durationMs, ok: false, sending: Promise.resolve({ success: false, status: 0 } as ChunkResponse<T>) };
    piece.sending = this.send(seq, audio, durationMs, false, auto).then((r) => {
      piece.ok = r.success;
      return r;
    });
    this.pieces.set(seq, piece);
    return piece;
  }

  /** A piece that is not the last, cut while the user talks: sent now. */
  addPiece(seq: number, audio: Blob, durationMs: number): void {
    if (this.stopped || this.pieces.has(seq)) return;
    this.start(seq, audio, durationMs);
  }

  /**
   * KAZI-1838, hands-free talk: a stretch of speech, sent now as an `auto` piece. The answer is the piece's own:
   * `202` (keep listening) or the role's turn (the server took it as the last piece).
   */
  addAutoPiece(seq: number, audio: Blob, durationMs: number): Promise<ChunkResponse<T>> {
    const had = this.pieces.get(seq);
    if (had) return had.sending;
    if (this.stopped) return Promise.resolve({ success: false, status: 0 } as ChunkResponse<T>);
    // The server ends a turn by itself only when every earlier piece has arrived. An earlier piece that failed
    // (the network, a 503) is sent again first, as a plain piece, so one lost piece does not leave the turn
    // waiting for Done. The new piece takes its place in the list at once, so a later one never overtakes it.
    const earlier = Array.from(this.pieces.values());
    const piece: Piece<T> = { seq, audio, durationMs, ok: false, sending: Promise.resolve({ success: false, status: 0 } as ChunkResponse<T>) };
    piece.sending = (async () => {
      for (const p of earlier) {
        if (this.finishing) break;
        // Done (KAZI-1845) stops the waiting: this piece goes at once, and `finish` looks after the earlier ones.
        const r = await Promise.race([p.sending, this.finishSignal.then(() => null)]);
        if (r === null) break;
        if (!r.success && !this.stopped && this.pieces.get(p.seq) === p) await this.start(p.seq, p.audio, p.durationMs).sending;
      }
      if (this.stopped) return { success: false, status: 0 } as ChunkResponse<T>;
      // After Done the last piece ends the turn: this one is a plain piece, answered at once.
      const auto = !this.finishing;
      piece.checking = auto;
      const r = await this.send(seq, audio, durationMs, false, auto);
      piece.checking = false;
      piece.ok = r.success;
      return r;
    })();
    this.pieces.set(seq, piece);
    return piece.sending;
  }

  /** The last piece (`meta.final`): sent once the earlier pieces have been; answers with the host's turn. */
  async finish(seq: number, audio: Blob, durationMs: number): Promise<ChunkResponse<T>> {
    this.finishing = true;
    this.finishNow();
    // Let the pieces that were waiting their turn go out before the list is read.
    await Promise.resolve();
    for (let round = 0; ; round += 1) {
      // KAZI-1845: a piece whose end-of-turn check is still running has been sent; its answer is not waited for
      // (it can take seconds). If it has not arrived after all, the `422` below sends it again.
      const waited = () => Array.from(this.pieces.values()).filter((p) => !p.checking);
      for (const p of waited()) {
        const r = await p.sending;
        // A piece the network lost even after its retries is sent once more before the last piece.
        if (!r.success && isNetwork(r) && !this.stopped) this.start(p.seq, p.audio, p.durationMs);
      }
      await Promise.all(waited().map((p) => p.sending));
      const res = await this.send(seq, audio, durationMs, true);
      if (res.success || res.status !== 422 || res.errorCode !== this.missingCode || round >= LIVE_MISSING_ROUNDS || this.stopped) {
        return res;
      }
      // An earlier piece has not arrived yet: send every earlier piece not known to have arrived again.
      for (const p of Array.from(this.pieces.values())) if (!p.ok) this.start(p.seq, p.audio, p.durationMs);
    }
  }

  /** For tests: the seqs sent so far. */
  get pieceSeqs(): number[] {
    return Array.from(this.pieces.keys());
  }
}
