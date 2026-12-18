/**
 * @vitest-environment jsdom
 *
 * KAZI-1705 — a mystery case in the player: lines, then choice cards; a pick moves on; an accusation leads to
 * an ending; the listener's place is written as each node is entered; the speed is the answer's `rate` and is
 * never saved; the AI label; continue / start over; a case that is not available.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  home: vi.fn(),
  getCase: vi.fn(),
  progress: vi.fn(),
  prefs: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: m.push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/radio/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/api')>()),
  getRadioHome: m.home,
  patchRadioPrefs: m.prefs,
}));
vi.mock('@/lib/radio/case-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/case-api')>()),
  getRadioCase: m.getCase,
  putRadioCaseProgress: m.progress,
}));

import { useUIStore } from '@/lib/store';
import { CasePlayerScreen } from '@/components/radio/case-player';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import { caseLine, radioCase } from '@/lib/radio/kazi-1705-case-fixture';

class FakeAudio {
  static all: FakeAudio[] = [];
  /** Every source that was started, in order. */
  static played: string[] = [];
  src = '';
  playbackRate = 1;
  paused = true;
  currentTime = 0;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeAudio.all.push(this);
  }
  play() {
    this.paused = false;
    FakeAudio.played.push(this.src);
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}

const HOME = {
  continue_listening: [],
  stories: [],
  programs: [],
  profile: { band: 'B1', en_ratio: 0.4, voice_id: 'en_gb_f1', source: 'override' },
  prefs: { band_override: 'B1', bgm_on: false, speed: 1 },
  availability: { tts: true, asr: true, new_render: true },
  voices: ['en_gb_f1'],
  voice_samples: [],
};
const ok = <T,>(data: T) => ({ success: true, data });

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`));
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => (el as HTMLElement).click());
};
async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <CasePlayerScreen locale="zh" caseId="home_01" />
      </QueryClientProvider>
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const audio = () => FakeAudio.all[0];
/** The sentence playing ends: the player moves on. */
const endSentence = async () => {
  await act(async () => audio().onended?.());
};
const activeText = () => container.querySelector('[data-testid="radio-sentence"][aria-current="true"]')?.textContent;
const puts = () => m.progress.mock.calls.map(([id, p]) => ({ id, ...p, at: undefined }));
/** Through n1 (two lines) and n2's line: the choice cards are due. */
const toChoice = async () => {
  await endSentence();
  await endSentence();
  await endSentence();
};
/** From the choice cards, by the kitchen, into the accusation node: its line is being spoken. */
const toAccuse = async () => {
  await click(qa('radio-choice')[0]);
  await endSentence(); // n3 heard: on to n5
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  FakeAudio.all = [];
  FakeAudio.played = [];
  vi.stubGlobal('Audio', FakeAudio);
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  m.home.mockResolvedValue(ok(HOME));
  m.getCase.mockResolvedValue(ok(radioCase()));
  m.progress.mockResolvedValue(ok({ applied: true, progress: null }));
  m.prefs.mockResolvedValue({ success: false, status: 503, error: 'x' });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a mystery case in the player', () => {
  it('shows the title, the series and the levels, and plays the first node from its first line', async () => {
    await mount();
    expect(m.getCase).toHaveBeenCalledWith('home_01', null);
    expect(q('radio-title')?.textContent).toBe('The missing cake');
    // The header of the other players: cover, title, and under it the series and the case's number.
    expect(q('radio-now-playing-detail')?.textContent).toContain('Small cases at home');
    expect(q('radio-now-playing-detail')?.textContent).toContain('radio.cases.caseNumber');
    expect(q('radio-now-playing')?.querySelector('[data-kind="story"]')).not.toBeNull();
    // Header, level switch, AI label, captions: in that order, the first three outside the scrolling part.
    const order = ['radio-title', 'radio-case-levels', 'radio-aigc-label', 'radio-captions'].map((id) => q(id));
    for (let i = 0; i + 1 < order.length; i++) {
      if (order[i] && order[i + 1]) expect(order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(q('radio-case-levels')).not.toBeNull();
    expect(qa('radio-case-levels').length).toBe(1);
    expect(q('radio-case-level-A2')?.getAttribute('aria-checked')).toBe('true');
    expect(q('radio-case-level-A1')?.getAttribute('aria-checked')).toBe('false');
    expect(audio().src).toBe('https://e/1.mp3');
    expect(activeText()).toBe('Line 1.');
  });

  it("captions name a character and not the narrator; the line being spoken is the highlighted one", async () => {
    await mount();
    const rows = qa('radio-sentence');
    expect(rows.length).toBe(2); // only the node being played, not the whole graph
    expect(rows[0].querySelector('[data-testid="radio-sentence-speaker"]')).toBeNull();
    expect(rows[1].querySelector('[data-testid="radio-sentence-speaker"]')?.textContent).toBe('Mia');
    await endSentence();
    expect(audio().src).toBe('https://e/2.mp3');
    expect(activeText()).toBe('MiaLine 2.');
  });

  it('a scene goes on by itself; the choice cards appear only after the choice node\'s lines', async () => {
    await mount();
    expect(q('radio-choices')).toBeNull();
    await endSentence();
    await endSentence(); // n1 heard: on to n2 without a tap
    expect(audio().src).toBe('https://e/3.mp3');
    expect(qa('radio-sentence').length).toBe(3); // what was heard stays above
    expect(q('radio-choices')).toBeNull(); // n2's line is still being spoken
    await endSentence();
    expect(q('radio-choices')?.getAttribute('data-kind')).toBe('choice');
    // Lettered A, B, C … in the order sent; a choice has no heading of its own (only the accusation asks).
    expect(qa('radio-choice').map((b) => b.textContent)).toEqual(['ALook in the kitchen', 'BAsk the neighbour']);
    expect(q('radio-case-question')).toBeNull();
    // Waiting for the listener: nothing else has started.
    expect(FakeAudio.played).toEqual(['https://e/1.mp3', 'https://e/2.mp3', 'https://e/3.mp3']);
  });

  it('picking a card moves on to its node', async () => {
    await mount();
    await toChoice();
    await click(qa('radio-choice')[1]);
    expect(q('radio-choices')).toBeNull();
    expect(audio().src).toBe('https://e/5.mp3'); // n4, the neighbour
    expect(activeText()).toBe('Line 5.');
  });

  it('the accusation is set apart and asks who did it; the pick leads to the ending', async () => {
    await mount();
    await toChoice();
    await toAccuse();
    expect(q('radio-choices')).toBeNull(); // n5's line first
    await endSentence();
    expect(q('radio-choices')?.getAttribute('data-kind')).toBe('accuse');
    expect(q('radio-case-question')?.textContent).toBe('radio.cases.accuse');
    expect(q('radio-case-ending')).toBeNull();
    await click(qa('radio-choice')[0]); // the brother
    expect(audio().src).toBe('https://e/7.mp3');
    expect(q('radio-case-ending')).toBeNull(); // the reveal is still being spoken
    await endSentence();
    expect(q('radio-case-ending')?.getAttribute('data-ending')).toBe('solved');
    expect(q('radio-case-ending')?.textContent).toContain('radio.cases.ending.solved');
    expect(q('radio-case-home')?.getAttribute('href')).toBe('/zh/radio');
  });

  it.each([
    [1, 'wrong'],
    [2, 'half'],
  ] as const)('accusation card %i ends as %s', async (card, ending) => {
    await mount();
    await toChoice();
    await toAccuse();
    await endSentence();
    await click(qa('radio-choice')[card]);
    await endSentence();
    expect(q('radio-case-ending')?.getAttribute('data-ending')).toBe(ending);
    expect(q('radio-case-ending')?.textContent).toContain(`radio.cases.ending.${ending}`);
  });

  it('"listen again" starts from the first node and writes that', async () => {
    await mount();
    await toChoice();
    await toAccuse();
    await endSentence();
    await click(qa('radio-choice')[0]);
    await endSentence();
    m.progress.mockClear();
    await click(q('radio-case-again'));
    expect(q('radio-case-ending')).toBeNull();
    expect(audio().src).toBe('https://e/1.mp3');
    expect(qa('radio-sentence').length).toBe(2);
    expect(puts()).toEqual([{ id: 'home_01', level: 'A2', scriptChecksum: 'sha256:abc', nodeId: 'n1', path: ['n1'], at: undefined }]);
  });

  it('writes the place once as each node is entered, with the path so far', async () => {
    await mount();
    const base = { id: 'home_01', level: 'A2', scriptChecksum: 'sha256:abc', at: undefined };
    expect(puts()).toEqual([{ ...base, nodeId: 'n1', path: ['n1'] }]);
    await endSentence(); // still in n1
    expect(m.progress).toHaveBeenCalledTimes(1);
    await endSentence(); // → n2
    expect(puts().at(-1)).toEqual({ ...base, nodeId: 'n2', path: ['n1', 'n2'] });
    await endSentence(); // the cards: no new node
    expect(m.progress).toHaveBeenCalledTimes(2);
    await toAccuse();
    await endSentence();
    await click(qa('radio-choice')[0]);
    await endSentence();
    expect(puts().map((p) => p.nodeId)).toEqual(['n1', 'n2', 'n3', 'n5', 'r1']);
    expect(puts().at(-1)?.path).toEqual(['n1', 'n2', 'n3', 'n5', 'r1']);
  });

  it('a write that fails does not stop the case', async () => {
    m.progress.mockRejectedValue(new Error('offline'));
    await mount();
    await endSentence();
    await endSentence();
    expect(audio().src).toBe('https://e/3.mp3');
  });
});

describe('speed in a case', () => {
  const slider = () => q('radio-speed') as HTMLInputElement;
  const drag = async (v: number) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      set.call(slider(), String(v));
      slider().dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      slider().dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
      slider().dispatchEvent(new Event('pointerup', { bubbles: true }));
    });
  };

  it("starts at the answer's rate, not at the account's speed", async () => {
    await mount(); // the account says 1×, the case says 0.8×
    expect(slider().value).toBe('0.8');
    expect(audio().playbackRate).toBe(0.8);
  });

  it('moving the slider changes this page only: nothing goes to the account or the device', async () => {
    await mount();
    await click(q('radio-play-pause')); // the slider is locked while a sentence plays
    await drag(1.1);
    expect(slider().value).toBe('1.1');
    await click(q('radio-play-pause'));
    expect(audio().playbackRate).toBe(1.1);
    expect(m.prefs).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('kazi.radio.defaultSpeed')).toBeNull();
  });

  it("another level is fetched with ?level=, starts from the top and at that level's rate", async () => {
    await mount();
    await endSentence();
    await endSentence(); // in n2
    await click(q('radio-play-pause'));
    await drag(1.2);
    m.getCase.mockResolvedValue(ok(radioCase({ level: 'A1', rate: 0.7, script_checksum: 'sha256:a1' })));
    await click(q('radio-case-level-A1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(m.getCase).toHaveBeenLastCalledWith('home_01', 'A1');
    expect(q('radio-case-level-A1')?.getAttribute('aria-checked')).toBe('true');
    expect(slider().value).toBe('0.7');
    expect(audio().src).toBe('https://e/1.mp3');
    expect(audio().playbackRate).toBe(0.7);
    expect(qa('radio-sentence').length).toBe(2);
    expect(puts().at(-1)).toMatchObject({ level: 'A1', scriptChecksum: 'sha256:a1', nodeId: 'n1', path: ['n1'] });
    expect(m.prefs).not.toHaveBeenCalled();
  });

  it('a level picked here starts from the top even when that level has a stored place', async () => {
    await mount();
    m.getCase.mockResolvedValue(ok(radioCase({ level: 'B1', rate: 0.85, resume: { node_id: 'n5', path: ['n1', 'n2', 'n3', 'n5'] } })));
    await click(q('radio-case-level-B1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(q('radio-case-resume')).toBeNull();
    expect(audio().src).toBe('https://e/1.mp3');
  });
});

describe('a level switch that is refused', () => {
  it.each([
    [409, 'case_unavailable', 'radio.cases.unavailable'],
    [422, 'invalid_request', 'radio.cases.unavailable'],
    [503, undefined, 'radio.offline'],
  ])('%i: the level that is playing stays, and a toast says so', async (status, errorCode, said) => {
    const toast = vi.spyOn(useUIStore.getState(), 'showToast');
    useUIStore.setState({ showToast: toast as never });
    await mount();
    await endSentence(); // on line 2 of n1
    const before = puts().length;
    m.getCase.mockResolvedValue({ success: false, status, errorCode, error: 'x' });
    await click(q('radio-case-level-A1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(m.getCase).toHaveBeenLastCalledWith('home_01', 'A1');
    expect(toast).toHaveBeenCalledWith(said);
    expect(q('radio-case-missing')).toBeNull();
    expect(q('radio-case-level-A2')?.getAttribute('aria-checked')).toBe('true');
    expect(audio().src).toBe('https://e/2.mp3'); // still where it was
    expect(activeText()).toBe('MiaLine 2.');
    expect(puts().length).toBe(before);
    expect(m.replace).not.toHaveBeenCalled();
  });
});

describe('the wait after a line, and a line with no voice', () => {
  it('pause_ms is waited out, divided by the speed, before the next line', async () => {
    const c = radioCase();
    c.nodes[0].lines[0] = caseLine(1, { pause_ms: 800 });
    m.getCase.mockResolvedValue(ok(c));
    await mount();
    vi.useFakeTimers();
    await endSentence();
    expect(audio().src).toBe('https://e/1.mp3'); // waiting
    await act(async () => vi.advanceTimersByTime(999)); // 800 / 0.8 = 1000
    expect(audio().src).toBe('https://e/1.mp3');
    await act(async () => vi.advanceTimersByTime(1));
    expect(audio().src).toBe('https://e/2.mp3');
  });

  it('a line with no audio_url is shown for a reading time, then the case goes on', async () => {
    const c = radioCase();
    c.nodes[0].lines = [caseLine(1, { audio_url: null }), caseLine(2)];
    m.getCase.mockResolvedValue(ok(c));
    await mount();
    expect(FakeAudio.played).toEqual([]); // captions only
    expect(activeText()).toBe('Line 1.');
    vi.useFakeTimers();
    // The mount already started the 2 s reading pause on a real timer; restart the line under fake timers.
    await click(q('radio-play-pause'));
    await click(q('radio-play-pause'));
    await act(async () => vi.advanceTimersByTime(2000 / 0.8 - 1));
    expect(FakeAudio.played).toEqual([]);
    await act(async () => vi.advanceTimersByTime(1));
    expect(FakeAudio.played).toEqual(['https://e/2.mp3']);
  });
});

describe('the AI label on a case', () => {
  it("the header shows the series' cover from the radio home, with the AI badge where the region labels", async () => {
    m.home.mockResolvedValue(
      ok({
        ...HOME,
        availability: { ...HOME.availability, aigc_label: true },
        case_series: [{ series_id: 'home', title: 'x', cover_url: 'https://e/series.png', cases: [] }],
      })
    );
    await mount();
    const head = q('radio-now-playing');
    expect(head?.querySelector('img')?.getAttribute('src')).toBe('https://e/series.png');
    expect(head?.querySelector('[data-testid="radio-cover-ai"]')).not.toBeNull();
  });

  it('no series cover on the home: the story fallback, no image and no badge', async () => {
    await mount();
    const head = q('radio-now-playing');
    expect(head?.querySelector('img')).toBeNull();
    expect(head?.querySelector('[data-kind="story"]')).not.toBeNull();
    expect(head?.querySelector('[data-testid="radio-cover-ai"]')).toBeNull();
  });

  it('where the home says to label: the line under the header, and the rhythm once before the first voiced line', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, availability: { ...HOME.availability, aigc_label: true } }));
    await mount();
    expect(q('radio-aigc-label')?.textContent).toBe('radio.player.aigcLabel');
    expect(audio().src).toBe(AIGC_MORSE_URL);
    expect(audio().playbackRate).toBe(1);
    await endSentence(); // the rhythm ends
    expect(audio().src).toBe('https://e/1.mp3');
    await endSentence();
    await endSentence(); // a new node: no second rhythm
    expect(FakeAudio.played.filter((s) => s === AIGC_MORSE_URL).length).toBe(1);
    expect(audio().src).toBe('https://e/3.mp3');
  });

  it('where the home says not to: no line, no rhythm', async () => {
    await mount();
    expect(q('radio-aigc-label')).toBeNull();
    expect(FakeAudio.played).toEqual(['https://e/1.mp3']);
  });

  it('the home could not be read: labelled anyway', async () => {
    m.home.mockResolvedValue({ success: false, status: 503, error: 'x' });
    await mount();
    expect(q('radio-aigc-label')).not.toBeNull();
    expect(audio().src).toBe(AIGC_MORSE_URL);
  });
});

describe('a case with a stored place', () => {
  const RESUME = { node_id: 'n5', path: ['n1', 'n2', 'n4', 'n5'] };

  it('asks before anything plays or is written', async () => {
    m.getCase.mockResolvedValue(ok(radioCase({ resume: RESUME })));
    await mount();
    expect(q('radio-case-resume')).not.toBeNull();
    expect(q('radio-case-continue')?.textContent).toBe('radio.cases.resume.continue');
    expect(q('radio-case-start-over')?.textContent).toBe('radio.cases.resume.restart');
    expect(FakeAudio.played).toEqual([]);
    expect(m.progress).not.toHaveBeenCalled();
    expect(q('radio-captions')).toBeNull();
  });

  it('"continue" starts at the first line of the stored node, with the stored path', async () => {
    m.getCase.mockResolvedValue(ok(radioCase({ resume: RESUME })));
    await mount();
    await click(q('radio-case-continue'));
    expect(q('radio-case-resume')).toBeNull();
    expect(audio().src).toBe('https://e/6.mp3');
    expect(puts()).toEqual([{ id: 'home_01', level: 'A2', scriptChecksum: 'sha256:abc', nodeId: 'n5', path: RESUME.path, at: undefined }]);
    await endSentence();
    await click(qa('radio-choice')[1]);
    expect(puts().at(-1)?.path).toEqual([...RESUME.path, 'r2']);
  });

  it('"start over" starts at the first node and writes that', async () => {
    m.getCase.mockResolvedValue(ok(radioCase({ resume: RESUME })));
    await mount();
    await click(q('radio-case-start-over'));
    expect(audio().src).toBe('https://e/1.mp3');
    expect(puts()).toEqual([{ id: 'home_01', level: 'A2', scriptChecksum: 'sha256:abc', nodeId: 'n1', path: ['n1'], at: undefined }]);
  });

  it('a stored place the graph does not have is not offered', async () => {
    m.getCase.mockResolvedValue(ok(radioCase({ resume: { node_id: 'gone', path: ['n1', 'gone'] } })));
    await mount();
    expect(q('radio-case-resume')).toBeNull();
    expect(audio().src).toBe('https://e/1.mp3');
  });
});

describe('a case that cannot be played', () => {
  it.each([
    [404, 'case_not_found'],
    [409, 'case_unavailable'],
    [422, 'invalid_request'],
  ])('%i %s: "not available" with a link back to the radio home', async (status, errorCode) => {
    m.getCase.mockResolvedValue({ success: false, status, errorCode, error: 'x' });
    await mount();
    expect(q('radio-case-missing')?.textContent).toContain('radio.cases.unavailable');
    expect(q('radio-case-home')?.getAttribute('href')).toBe('/zh/radio');
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.progress).not.toHaveBeenCalled();
  });

  it('a 404 with no case code is the radio switched off: back to the radio home', async () => {
    m.getCase.mockResolvedValue({ success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND', error: 'Not Found' });
    await mount();
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
  });

  it('any other failure offers a retry', async () => {
    m.getCase.mockResolvedValueOnce({ success: false, status: 503, error: 'x' });
    await mount();
    expect(q('radio-case-missing')?.textContent).toContain('radio.offline');
    await click(q('radio-case-missing')!.querySelector('button'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(q('radio-title')?.textContent).toBe('The missing cake');
  });
});
