/**
 * KAZI-1838 — hands-free talk, the uploader: an `auto` piece carries `auto`, and an earlier piece that failed is
 * sent again before the next one, because the server ends a turn by itself only when every earlier piece is there.
 */
import { describe, expect, it } from 'vitest';

import { LiveTurnUpload, type PostChunk } from '@/lib/radio/live-uploader';

type Sent = { seq: number; final: boolean; auto: boolean };
const blob = () => new Blob(['x']);
const ok202 = (seq: number) => ({ success: true, status: 202, data: { received: seq } });

function uploader(answer: (sent: Sent, nth: number) => unknown) {
  const sent: Sent[] = [];
  const post = (async (a: { seq: number; final: boolean; auto?: boolean }) => {
    const s = { seq: a.seq, final: a.final, auto: a.auto === true };
    sent.push(s);
    return answer(s, sent.filter((x) => x.seq === s.seq).length);
  }) as unknown as PostChunk<{ kind: string }>;
  const up = new LiveTurnUpload<{ kind: string }>({ sessionId: 's1', turnId: 't1', mime: 'audio/webm', post, sleep: async () => undefined, missingCode: 'scenario_chunks_missing' });
  return { up, sent };
}

describe('KAZI-1838 auto pieces', () => {
  it('sends each piece once, marked auto, and hands back its own answer', async () => {
    const { up, sent } = uploader((s) => (s.seq === 2 ? { success: true, status: 200, data: { kind: 'reply' } } : ok202(s.seq)));
    expect((await up.addAutoPiece(1, blob(), 2000)).status).toBe(202);
    expect((await up.addAutoPiece(2, blob(), 2000)).data).toEqual({ kind: 'reply' });
    expect(sent).toEqual([
      { seq: 1, final: false, auto: true },
      { seq: 2, final: false, auto: true },
    ]);
    // asked again for the same piece: the same answer, nothing sent twice
    expect((await up.addAutoPiece(2, blob(), 2000)).data).toEqual({ kind: 'reply' });
    expect(sent).toHaveLength(2);
  });

  it('a piece that failed is sent again, as a plain piece, before the next auto piece', async () => {
    const { up, sent } = uploader((s, nth) => (s.seq === 1 && nth === 1 ? { success: false, status: 503 } : ok202(s.seq)));
    expect((await up.addAutoPiece(1, blob(), 2000)).status).toBe(503);
    expect((await up.addAutoPiece(2, blob(), 2000)).status).toBe(202);
    expect(sent).toEqual([
      { seq: 1, final: false, auto: true },
      { seq: 1, final: false, auto: false },
      { seq: 2, final: false, auto: true },
    ]);
  });

  it('a later piece never overtakes the one before it while that one is still being sent', async () => {
    let release: (v: unknown) => void = () => undefined;
    const { up, sent } = uploader((s) => (s.seq === 1 ? new Promise((r) => { release = r; }) : ok202(s.seq)));
    const first = up.addAutoPiece(1, blob(), 2000);
    const second = up.addAutoPiece(2, blob(), 2000);
    await Promise.resolve();
    expect(sent.map((s) => s.seq)).toEqual([1]);
    release(ok202(1));
    await Promise.all([first, second]);
    expect(sent.map((s) => s.seq)).toEqual([1, 2]);
  });

  it('Done after auto pieces sends the last piece as final, and nothing after stop', async () => {
    const { up, sent } = uploader((s) => (s.final ? { success: true, status: 200, data: { kind: 'reply' } } : ok202(s.seq)));
    await up.addAutoPiece(1, blob(), 2000);
    expect((await up.finish(2, blob(), 1000)).data).toEqual({ kind: 'reply' });
    expect(sent[sent.length - 1]).toEqual({ seq: 2, final: true, auto: false });
    up.stop();
    expect((await up.addAutoPiece(3, blob(), 2000)).success).toBe(false);
    expect(sent).toHaveLength(2);
  });

  it('KAZI-1845: Done does not wait for a check that is still running, and a waiting piece goes as a plain one', async () => {
    const release: Record<number, (v: unknown) => void> = {};
    const { up, sent } = uploader((s) =>
      s.final ? { success: true, status: 200, data: { kind: 'reply' } } : s.auto ? new Promise((r) => { release[s.seq] = r; }) : ok202(s.seq)
    );
    const first = up.addAutoPiece(1, blob(), 2000); // its end-of-turn check never comes back in this test
    const second = up.addAutoPiece(2, blob(), 2000); // waits its turn behind piece 1
    await Promise.resolve();
    expect(sent.map((s) => s.seq)).toEqual([1]);
    const answer = await up.finish(3, blob(), 800);
    expect(answer.data).toEqual({ kind: 'reply' });
    expect(sent).toEqual([
      { seq: 1, final: false, auto: true },
      { seq: 2, final: false, auto: false },
      { seq: 3, final: true, auto: false },
    ]);
    expect((await second).status).toBe(202);
    release[1](ok202(1));
    expect((await first).status).toBe(202);
  });

  it('KAZI-1845: a piece still being checked that never arrived is sent again when the last piece finds it missing', async () => {
    let finals = 0;
    const { up, sent } = uploader((s) => {
      if (s.final) {
        finals += 1;
        return finals === 1 ? { success: false, status: 422, errorCode: 'scenario_chunks_missing' } : { success: true, status: 200, data: { kind: 'reply' } };
      }
      return s.auto ? new Promise(() => undefined) : ok202(s.seq);
    });
    void up.addAutoPiece(1, blob(), 2000);
    await Promise.resolve();
    expect((await up.finish(2, blob(), 800)).data).toEqual({ kind: 'reply' });
    expect(sent).toEqual([
      { seq: 1, final: false, auto: true },
      { seq: 2, final: true, auto: false },
      { seq: 1, final: false, auto: false },
      { seq: 2, final: true, auto: false },
    ]);
  });
});
