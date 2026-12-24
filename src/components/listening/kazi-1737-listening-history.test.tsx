/**
 * @vitest-environment jsdom
 *
 * KAZI-1737, slice 4 — History, the word list and clearing from Me (kazispace-ui easy-listening.md 0.4,
 * "History", "Word list", "Clearing from Me").
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  history: vi.fn(),
  stats: vi.fn(),
  vocab: vi.fn(),
  vocabDel: vi.fn(),
  item: vi.fn(),
  event: vi.fn(),
  home: vi.fn(),
  clear: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/perf/nav-intent', () => ({ markNavIntent: () => {} }));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/store', () => ({ useUIStore: (sel: (s: { showToast: typeof m.toast }) => unknown) => sel({ showToast: m.toast }) }));
vi.mock('@/lib/fun-listening/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/fun-listening/api')>()),
  getFunListeningHistory: m.history,
  getFunListeningStats: m.stats,
  getFunListeningVocab: m.vocab,
  deleteFunListeningVocab: m.vocabDel,
  getFunListeningItem: m.item,
  postFunListeningEvent: m.event,
  getFunListeningHome: m.home,
  deleteFunListeningHistory: m.clear,
}));

import { ClearFunListeningRow } from '@/components/listening/clear-fun-listening-row';
import { HistoryTab, replayEntriesOf, shareLabel } from '@/components/listening/history-tab';
import { ListeningWordList } from '@/components/listening/listening-word-list';
import type { FunListeningHistoryRow, FunListeningStats } from '@/types/fun-listening';

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode, error: 'x' });

const stats = (over: Partial<FunListeningStats> = {}): FunListeningStats => ({
  listen_minutes: 42,
  streak_days: 3,
  finished: 5,
  question_accuracy: 0.8,
  questions_total: 10,
  dictation_accuracy: null,
  blanks_total: 0,
  vocab_count: 7,
  ...over,
});

const row = (over: Partial<FunListeningHistoryRow> = {}): FunListeningHistoryRow => ({
  attempt_id: 'a1',
  item_id: '2026-12-23/sd-01',
  kind: 'scene_dialogue',
  title_zh: '点咖啡',
  title_en: 'Ordering coffee',
  band: 'B1',
  score: { correct: 1, total: 2 },
  created_at: '2026-12-23T03:00:00Z',
  withdrawn: false,
  ...over,
});

let root: Root;
let host: HTMLDivElement;

async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(node);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

beforeEach(() => {
  vi.resetAllMocks();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('History', () => {
  it('shows the numbers, a dash for a share with nothing done, and links the word count to the word list', async () => {
    m.stats.mockResolvedValue(ok(stats()));
    m.history.mockResolvedValue(ok({ items: [row()], next_cursor: null }));
    await render(<HistoryTab locale="zh" labelled />);
    expect(q('listening-stats-minutes')?.textContent).toBe('listening.stats.minutes:{"n":42}');
    expect(q('listening-stats-questions')?.textContent).toBe('listening.stats.questions:{"percent":"80"}');
    expect(q('listening-stats-dictation')?.textContent).toBe('listening.stats.dictation:{"percent":"—"}');
    expect(q('listening-stats-words')?.getAttribute('href')).toBe('/zh/listening/words');
  });

  it('lists each check newest first, opens the practice from History, and dims a withdrawn one', async () => {
    m.stats.mockResolvedValue(ok(stats()));
    m.history.mockResolvedValue(
      ok({
        items: [row(), row({ attempt_id: 'a2', item_id: 'old/x', withdrawn: true }), row({ attempt_id: 'a3', kind: 'dictation', band: '-' })],
        next_cursor: null,
      })
    );
    await render(<HistoryTab locale="zh" labelled />);
    const first = q('listening-history-row-a1');
    expect(first?.tagName).toBe('A');
    expect(first?.getAttribute('href')).toBe('/zh/listening/item/2026-12-23/sd-01?from=history&band=B1');
    // A dictation's row carries no level.
    expect(q('listening-history-row-a3')?.getAttribute('href')).toBe('/zh/listening/item/2026-12-23/sd-01?from=history');
    expect(first?.textContent).toContain('点咖啡');
    expect(first?.textContent).toContain('listening.history.score:{"correct":1,"total":2}');
    const gone = q('listening-history-row-a2');
    expect(gone?.tagName).toBe('DIV');
    expect(gone?.textContent).toContain('listening.history.withdrawn');
    // A dictation's "-" level is not shown.
    expect(q('listening-history-row-a3')?.querySelector('[data-testid="listening-history-band"]')).toBeNull();
  });

  it('says nothing yet, with no replay button, when there is no history', async () => {
    m.stats.mockResolvedValue(ok(stats({ question_accuracy: null, vocab_count: 0 })));
    m.history.mockResolvedValue(ok({ items: [], next_cursor: null }));
    await render(<HistoryTab locale="en" labelled={false} />);
    expect(q('listening-history-empty')).not.toBeNull();
    expect(q('listening-replay-all')).toBeNull();
  });

  it('shows the region error with retry when a read fails', async () => {
    m.stats.mockResolvedValue(fail(500));
    m.history.mockResolvedValue(ok({ items: [], next_cursor: null }));
    await render(<HistoryTab locale="en" labelled={false} />);
    expect(q('listening-history-error')).not.toBeNull();
    m.stats.mockResolvedValue(ok(stats()));
    await act(async () => {
      (q('listening-history-error')?.querySelector('button') as HTMLButtonElement).click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(q('listening-history')).not.toBeNull();
  });

  it('replays done practice once each, in order, skipping withdrawn ones', () => {
    const entries = replayEntriesOf([
      row(),
      row({ attempt_id: 'a2' }),
      row({ attempt_id: 'a3', item_id: 'x/1', withdrawn: true }),
      row({ attempt_id: 'a4', item_id: 'd/1', kind: 'dictation', band: '-' }),
    ]);
    expect(entries).toEqual([
      { itemId: '2026-12-23/sd-01', band: 'B1', kind: 'scene_dialogue' },
      { itemId: 'd/1', band: null, kind: 'dictation' },
    ]);
    expect(shareLabel(0.666)).toBe('67');
  });

  it('plays in a row with "1 of 2", sends replay, and moves on when one ends', async () => {
    m.stats.mockResolvedValue(ok(stats()));
    m.history.mockResolvedValue(ok({ items: [row(), row({ attempt_id: 'a4', item_id: 'd/1', kind: 'dictation', band: '-' })], next_cursor: null }));
    m.item.mockImplementation((id: string) =>
      Promise.resolve(ok({ item_id: id, kind: id === 'd/1' ? 'dictation' : 'scene_dialogue', band_served: id === 'd/1' ? '-' : 'B1', audio_url: `https://cdn/${id}.mp3` }))
    );
    await render(<HistoryTab locale="en" labelled={false} />);
    await act(async () => {
      q('listening-replay-all')?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(q('listening-replay-progress')?.textContent).toBe('listening.history.replayProgress:{"current":1,"total":2}');
    expect(m.event).toHaveBeenCalledWith(expect.objectContaining({ item_id: '2026-12-23/sd-01', kind: 'replay' }));
    const audios = (HTMLMediaElement.prototype.play as unknown as { mock: { contexts: HTMLMediaElement[] } }).mock.contexts;
    const el = audios[audios.length - 1];
    await act(async () => {
      el.onended?.(new Event('ended'));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(m.event).toHaveBeenCalledWith(expect.objectContaining({ item_id: '2026-12-23/sd-01', kind: 'finished' }));
    expect(q('listening-replay-progress')?.textContent).toBe('listening.history.replayProgress:{"current":2,"total":2}');
  });
});

describe('#397 review', () => {
  const plays = () => vi.mocked(HTMLMediaElement.prototype.play).mock.contexts as HTMLAudioElement[];
  const itemOk = (id: string, kind = 'scene_dialogue') =>
    ok({ item_id: id, kind, band_served: kind === 'dictation' ? '-' : 'B1', audio_url: `https://cdn/${id}.mp3` });
  async function startReplay(rows: FunListeningHistoryRow[], labelled: boolean) {
    m.stats.mockResolvedValue(ok(stats()));
    m.history.mockResolvedValue(ok({ items: rows, next_cursor: null }));
    m.event.mockResolvedValue({ success: true });
    await render(<HistoryTab locale="en" labelled={labelled} />);
    await act(async () => {
      q('listening-replay-all')?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });
  }
  const kinds = () => m.event.mock.calls.map((c) => c[0].kind);

  it('P2-1: progress every 15 seconds and at the end of each practice, then finished', async () => {
    m.item.mockImplementation((id: string) => Promise.resolve(itemOk(id)));
    await startReplay([row(), row({ attempt_id: 'b', item_id: 'b/1' })], false);
    const el = plays()[plays().length - 1];
    for (let s = 0; s <= 16; s += 1) {
      el.currentTime = s;
      await act(async () => {
        el.ontimeupdate?.(new Event('timeupdate'));
      });
    }
    expect(kinds()).toEqual(['replay', 'progress']);
    await act(async () => {
      el.onended?.(new Event('ended'));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(kinds().slice(0, 4)).toEqual(['replay', 'progress', 'progress', 'finished']);
  });

  it('P2-3: Pause during the Morse pauses it; Play resumes the Morse, never the practice', async () => {
    m.item.mockImplementation((id: string) => Promise.resolve(itemOk(id)));
    await startReplay([row()], true);
    const morse = plays()[0];
    expect(morse.src).toContain('/audio/aigc-ai-morse.wav');
    await act(async () => {
      q('listening-replay-toggle')?.click();
    });
    expect(vi.mocked(HTMLMediaElement.prototype.pause).mock.contexts).toContain(morse);
    await act(async () => {
      q('listening-replay-toggle')?.click();
    });
    expect(plays().filter((e) => e !== morse)).toHaveLength(0);
    await act(async () => {
      morse.onended?.(new Event('ended'));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(plays().filter((e) => e !== morse)).toHaveLength(1);
    expect(kinds()).toContain('replay');
  });

  it('P2-4: a 14-to-17 pause stops with its message; another failure shows the region error; gone is skipped', async () => {
    m.item.mockResolvedValue({ success: false, status: 403, errorCode: 'fl_rest_time', error: 'Rest time' });
    await startReplay([row()], false);
    expect(q('listening-replay-paused')?.textContent).toBe('Rest time');
    act(() => root.unmount());
    root = createRoot(host);
    m.item.mockReset();
    m.item
      .mockResolvedValueOnce({ success: false, status: 409, errorCode: 'fl_item_not_found' })
      .mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR' });
    await startReplay([row(), row({ attempt_id: 'b', item_id: 'b/1' })], false);
    await act(async () => {
      await Promise.resolve();
    });
    expect(m.item).toHaveBeenCalledTimes(2);
    expect(q('listening-replay-error')).not.toBeNull();
  });

  it('#397 re-review P2-1: Pause before the Morse loads (AbortError) does not start the practice', async () => {
    m.item.mockImplementation((id: string) => Promise.resolve(itemOk(id)));
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    );
    await startReplay([row()], true);
    await act(async () => {
      await Promise.resolve();
    });
    const morse = plays()[0];
    expect(morse.src).toContain('/audio/aigc-ai-morse.wav');
    expect(plays().filter((e) => e !== morse)).toHaveLength(0);
    expect(kinds()).not.toContain('replay');
    // Play now resumes the Morse, not the practice
    await act(async () => {
      q('listening-replay-toggle')?.click();
    });
    expect(plays().filter((e) => e !== morse)).toHaveLength(0);
  });

  it('#397 re-review P2-2: a failed audio link stops with the region error instead of sticking', async () => {
    m.item.mockImplementation((id: string) => Promise.resolve(itemOk(id)));
    await startReplay([row(), row({ attempt_id: 'b', item_id: 'b/1' })], false);
    const el = plays()[plays().length - 1];
    await act(async () => {
      el.onerror?.(new Event('error'));
    });
    expect(q('listening-replay-error')).not.toBeNull();
    expect(q('listening-replay-toggle')).toBeNull();
  });

  it('not blocking: no AI label while a dictation plays; the count is the list as it was at the start', async () => {
    m.item.mockImplementation((id: string) => Promise.resolve(itemOk(id, 'dictation')));
    await startReplay([row({ kind: 'dictation', band: '-' })], true);
    expect(q('listening-replay-aigc')).toBeNull();
    expect(plays().some((e) => e.src.includes('aigc-ai-morse'))).toBe(false);
    expect(q('listening-replay-progress')?.textContent).toBe('listening.history.replayProgress:{"current":1,"total":1}');
  });

  it('an AI-read dictation (ai_generated) carries the AI label and the Morse (#1414 review)', async () => {
    m.item.mockImplementation((id: string) =>
      Promise.resolve(ok({ item_id: id, kind: 'dictation', band_served: '-', ai_generated: true, audio_url: `https://cdn/${id}.mp3` }))
    );
    await startReplay([row({ kind: 'dictation', band: '-' })], true);
    expect(q('listening-replay-aigc')).not.toBeNull();
    expect(plays().some((e) => e.src.includes('aigc-ai-morse'))).toBe(true);
  });
});

describe('Word list', () => {
  it('removes a row at once with a toast, and puts it back if the request fails', async () => {
    m.vocab.mockResolvedValue(
      ok({
        items: [
          { vocab_id: 1, term: 'latte', gloss_zh: '拿铁', item_id: 'a', created_at: '2026-12-23T00:00:00Z' },
          { vocab_id: 2, term: 'size', gloss_zh: '尺寸', item_id: 'a', created_at: '2026-12-22T00:00:00Z' },
        ],
        next_cursor: null,
      })
    );
    await render(<ListeningWordList locale="zh" />);
    expect(q('listening-word-row-1')?.textContent).toContain('拿铁');
    expect(q('listening-word-remove-1')?.getAttribute('aria-label')).toBe('listening.words.remove');
    m.vocabDel.mockResolvedValueOnce({ success: true, status: 204 });
    await act(async () => {
      q('listening-word-remove-1')?.click();
    });
    expect(q('listening-word-row-1')).toBeNull();
    expect(m.toast).toHaveBeenCalledWith('listening.words.removed');
    m.vocabDel.mockResolvedValueOnce(fail(500));
    await act(async () => {
      q('listening-word-remove-2')?.click();
    });
    expect(q('listening-word-row-2')).not.toBeNull();
    expect(m.toast).toHaveBeenCalledWith('listening.words.removeFailed', 'error');
  });

  it('says so when the list is empty', async () => {
    m.vocab.mockResolvedValue(ok({ items: [], next_cursor: null }));
    await render(<ListeningWordList locale="en" />);
    expect(q('listening-words-empty')).not.toBeNull();
  });
});

describe('Clearing from Me', () => {
  it.each([
    [ok({}), true],
    [fail(403, 'fl_paid_required'), true],
    [fail(403, 'fl_not_in_audience'), true],
    [fail(403, 'fl_age_required'), true],
    [fail(404, 'REGION_ACCOUNT_NOT_FOUND'), false],
    [fail(500), false],
  ])('shows the row by GET home (%#)', async (res, shown) => {
    m.home.mockResolvedValue(res);
    await render(<ClearFunListeningRow authenticated />);
    expect(q('me-clear-fun-listening') != null).toBe(shown);
  });

  it('clears after confirming, waiting out "still being finished", then toasts cleared', async () => {
    vi.useFakeTimers();
    m.home.mockResolvedValue(ok({}));
    m.clear.mockResolvedValueOnce(fail(409, 'fl_attempt_in_progress')).mockResolvedValueOnce({ success: true, status: 204 });
    await render(<ClearFunListeningRow authenticated />);
    await act(async () => {
      q('me-clear-fun-listening')?.click();
    });
    expect(q('me-clear-fun-listening-dialog')?.textContent).toContain('mine.clearFunListening.body');
    await act(async () => {
      q('me-clear-fun-listening-confirm')?.click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(m.clear).toHaveBeenCalledTimes(2);
    expect(q('me-clear-fun-listening-dialog')).toBeNull();
    expect(m.toast).toHaveBeenCalledWith('mine.clearFunListening.cleared');
  });

  it('hides the row with no toast on "switched off", and says failed on anything else', async () => {
    m.home.mockResolvedValue(ok({}));
    m.clear.mockResolvedValueOnce(fail(500));
    await render(<ClearFunListeningRow authenticated />);
    await act(async () => {
      q('me-clear-fun-listening')?.click();
    });
    await act(async () => {
      q('me-clear-fun-listening-confirm')?.click();
    });
    expect(m.toast).toHaveBeenCalledWith('mine.clearFunListening.failed', 'error');
    m.clear.mockResolvedValueOnce(fail(404, 'REGION_ACCOUNT_NOT_FOUND'));
    await act(async () => {
      q('me-clear-fun-listening')?.click();
    });
    await act(async () => {
      q('me-clear-fun-listening-confirm')?.click();
    });
    expect(q('me-clear-fun-listening')).toBeNull();
    expect(m.toast).toHaveBeenCalledTimes(1);
  });
});
