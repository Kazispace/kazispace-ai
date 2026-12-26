/**
 * @vitest-environment jsdom
 *
 * KAZI-1737, slice 3 — the practice, quote and dictation pages and answering (kazispace-ui
 * easy-listening.md 0.4, "Practice page", "Quote page", "Answering", "Dictation page", "AI label").
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  item: vi.fn(),
  attempt: vi.fn(),
  dictation: vi.fn(),
  check: vi.fn(),
  event: vi.fn(),
  vocabAdd: vi.fn(),
  vocabDel: vi.fn(),
  home: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: vi.fn() }) }));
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
  getFunListeningHome: m.home,
  getFunListeningItem: m.item,
  postFunListeningAttempt: m.attempt,
  postFunListeningDictation: m.dictation,
  postFunListeningDictationCheck: m.check,
  postFunListeningEvent: m.event,
  postFunListeningVocab: m.vocabAdd,
  deleteFunListeningVocab: m.vocabDel,
}));

import { ListeningAnswering } from '@/components/listening/listening-answering';
import { ListeningItemPage } from '@/components/listening/listening-item-page';
import type { ListeningAudio } from '@/components/listening/use-listening-audio';
import { forgetListeningHome } from '@/components/listening/use-listening-home';
import { FIRST_CHARGE_NOTE_KEY, checkAnswers, formatRemaining, uuidV4FromRandom } from '@/lib/fun-listening/attempt';
import { listeningItemHref } from '@/lib/fun-listening/format';
import type { FunListeningAttemptResult, FunListeningItemDetail } from '@/types/fun-listening';

const subtitles = [
  { index: 1, start_ms: 0, end_ms: 4000, en: 'Can I get a latte?', zh: '我能要一杯拿铁吗？' },
  { index: 2, start_ms: 4000, end_ms: 9000, en: 'Sure, what size?', zh: '好的，要多大杯？' },
];

const practice = (over: Partial<FunListeningItemDetail> = {}): FunListeningItemDetail => ({
  item_id: '2026-12-23/sd-01',
  kind: 'scene_dialogue',
  title_zh: '点咖啡',
  title_en: 'Ordering coffee',
  band_served: 'B1',
  release_date: '2026-12-23',
  duration_ms: 9000,
  ai_generated: true,
  audio_url: 'https://cdn.example/a.mp3',
  subtitles,
  vocab: [{ term: 'latte', gloss_zh: '拿铁', cue: 1, vocab_id: null }],
  questions: [
    { qid: 'q1', type: 'choice', stem_en: 'What does she order?', options: ['Tea', 'A latte', 'Water'] },
    { qid: 'q2', type: 'choice', stem_en: 'What is asked next?', options: ['Size', 'Name'] },
  ],
  blanks: [],
  last_attempt: null,
  attempt_pending: false,
  ...over,
});

const result = (over: Partial<FunListeningAttemptResult> = {}): FunListeningAttemptResult => ({
  attempt_id: 'a1',
  band_served: 'B1',
  score: { correct: 1, total: 2 },
  results: [
    { qid: 'q1', choice: 1, correct: true, answer: 1, explanation_zh: '她说了 latte。', evidence_cues: [1] },
    { qid: 'q2', choice: 1, correct: false, answer: 0, explanation_zh: '问的是杯型。', evidence_cues: [2] },
  ],
  feedback: { status: 'ok', text_zh: '注意 size 的发音。', points: [], ai_generated: true },
  charge: { status: 'consumed', remaining: '12.50' },
  ...over,
});

const fakeAudio = (over: Partial<ListeningAudio> = {}): ListeningAudio => ({
  playing: false,
  prerolling: false,
  positionMs: 0,
  durationMs: 9000,
  speed: 1,
  heardHalf: true,
  failed: false,
  refusal: null,
  play: vi.fn(),
  pause: vi.fn(),
  seek: vi.fn(),
  back5: vi.fn(),
  setSpeed: vi.fn(),
  playRange: vi.fn(),
  rangePlaying: false,
  ...over,
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  window.localStorage.clear();
  window.localStorage.setItem(FIRST_CHARGE_NOTE_KEY, '1');
  forgetListeningHome();
  m.home.mockResolvedValue({ success: true, data: { default_band: 'B1', band_source: 'x', aigc_label: true } });
  m.event.mockResolvedValue({ success: true });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));
async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
  await flush();
}
const click = (id: string) => act(async () => q(id)!.click());

describe('checking rules', () => {
  it('in progress: the same id every time, at most 10 resends, then gave up', async () => {
    const send = vi.fn().mockResolvedValue({ success: false, status: 409, errorCode: 'fl_attempt_in_progress' });
    const out = await checkAnswers('id-1', send, async () => {});
    expect(out).toEqual({ kind: 'gaveUp' });
    expect(send).toHaveBeenCalledTimes(11);
    expect(new Set(send.mock.calls.map((c) => c[0]))).toEqual(new Set(['id-1']));
  });

  it('an id conflict: one new id, once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const send = vi
      .fn()
      .mockResolvedValueOnce({ success: false, status: 409, errorCode: 'fl_attempt_id_conflict' })
      .mockResolvedValueOnce({ success: true, data: result() });
    const out = await checkAnswers('id-1', send, async () => {});
    expect(out.kind).toBe('result');
    expect(send.mock.calls[1][0]).not.toBe('id-1');
  });

  it('a network failure keeps the id for the resend', async () => {
    const send = vi.fn().mockResolvedValue({ success: false, errorCode: 'NETWORK_ERROR' });
    expect(await checkAnswers('id-1', send, async () => {})).toEqual({ kind: 'failed', attemptId: 'id-1' });
  });

  it('the balance without trailing zeros, at most two decimals', () => {
    expect(formatRemaining('12.00')).toBe('12');
    expect(formatRemaining('12.50')).toBe('12.5');
    expect(formatRemaining('0.25')).toBe('0.25');
  });
});

describe('answering', () => {
  const noop = () => {};

  it('Check answers waits for every answer only; before half the audio, listenFirst is a hint, not a gate', async () => {
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio({ heardHalf: false })} onGone={noop} onReload={noop} />);
    const submit = q('listening-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(q('listening-listen-first')?.textContent).toBe('listening.listenFirst');
    await click('listening-option-q1-1');
    expect(submit.disabled).toBe(true);
    await click('listening-option-q2-0');
    expect(submit.disabled).toBe(false);
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />);
    expect(q('listening-listen-first')).toBeNull();
  });

  it('the first time: the credit note; confirming checks, closing does not; never again on the device', async () => {
    window.localStorage.removeItem(FIRST_CHARGE_NOTE_KEY);
    m.attempt.mockResolvedValue({ success: true, data: result() });
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />);
    await click('listening-option-q1-1');
    await click('listening-option-q2-1');
    await click('listening-submit');
    expect(q('listening-first-charge')?.textContent).toContain('listening.firstChargeNote');
    expect(m.attempt).not.toHaveBeenCalled();
    await click('listening-first-charge-ok');
    await flush();
    expect(m.attempt).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(FIRST_CHARGE_NOTE_KEY)).toBe('1');
    const body = m.attempt.mock.calls[0][1];
    expect(body.band).toBe('B1');
    expect(body.answers).toEqual([
      { qid: 'q1', choice: 1 },
      { qid: 'q2', choice: 1 },
    ]);
    expect(typeof body.attempt_id).toBe('string');
  });

  it('the result: right/wrong as words, the right option marked, explanation, replay line, AI feedback, credit line, try again (1 credit)', async () => {
    m.attempt.mockResolvedValue({ success: true, data: result() });
    const audio = fakeAudio();
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={audio} onGone={noop} onReload={noop} />);
    await click('listening-option-q1-1');
    await click('listening-option-q2-1');
    await click('listening-submit');
    await flush();
    expect(q('listening-result-q1')?.textContent).toContain('listening.result.correct');
    expect(q('listening-result-q2')?.textContent).toContain('listening.result.wrong');
    expect(q('listening-result-q2')?.textContent).toContain('问的是杯型。');
    expect(q('listening-right-q2')?.getAttribute('aria-label')).toBe('listening.result.correct');
    await click('listening-replay-q2');
    expect(audio.playRange).toHaveBeenCalledWith(4000, 9000);
    expect(q('listening-feedback-ai')?.textContent).toBe('listening.feedback.aiLabel');
    expect(q('listening-feedback')?.textContent).toContain('注意 size 的发音。');
    expect(q('listening-charge-used')?.textContent).toBe('listening.charge.used:{"n":12.5}');
    expect(q('listening-try-again')?.textContent).toBe('listening.retryCharged');
    await click('listening-try-again');
    expect(q('listening-result-q1')).toBeNull();
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(true);
  });

  it('feedback by status: fallback has no AI label; insufficient offers credits; off has no box; nothing charged ⇒ plain try again', async () => {
    const points = [{ tag: 'linking', cue: 2, note_zh: '注意连读。' }];
    for (const [status, charge] of [
      ['fallback', 'refunded'],
      ['insufficient', 'insufficient'],
      ['off', 'free'],
    ] as const) {
      await render(
        <ListeningAnswering
          key={status}
          locale="zh"
          item={practice({ last_attempt: result({ feedback: { status, points, text_zh: null }, charge: { status: charge, remaining: '0.00' } }) })}
          band="B1"
          audio={fakeAudio()}
          onGone={noop}
          onReload={noop}
        />
      );
      expect(q('listening-charge-used')).toBeNull();
      expect(q('listening-try-again')?.textContent).toBe('listening.retry');
      if (status === 'off') expect(q('listening-feedback')).toBeNull();
      else expect(q('listening-feedback')?.textContent).toContain('注意连读。');
      expect(q('listening-feedback-ai')).toBeNull();
      if (status === 'insufficient') {
        expect(q('listening-feedback-buy')?.getAttribute('href')).toBe('/zh/subscription?return=listening&first=pack');
      }
    }
  });

  it('an earlier result shows at once; a check still being finished shows attemptPending and asks again after 30 s', async () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    await act(async () => root.render(
      <ListeningAnswering locale="zh" item={practice({ attempt_pending: true })} band="B1" audio={fakeAudio()} onGone={noop} onReload={reload} />
    ));
    expect(q('listening-attempt-pending')?.textContent).toBe('listening.attemptPending');
    expect(q('listening-submit')).toBeNull();
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(reload).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('gave up after the resends: the feedback box says so', async () => {
    vi.useFakeTimers();
    m.attempt.mockResolvedValue({ success: false, status: 409, errorCode: 'fl_attempt_in_progress' });
    await act(async () => root.render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />));
    await act(async () => q('listening-option-q1-1')!.click());
    await act(async () => q('listening-option-q2-1')!.click());
    await act(async () => q('listening-submit')!.click());
    expect(q('listening-feedback-loading')?.textContent).toBe('listening.feedback.loading');
    for (let i = 0; i < 12; i++) await act(async () => vi.advanceTimersByTimeAsync(1500));
    expect(q('listening-feedback-gave-up')?.textContent).toBe('listening.feedback.gaveUp');
    expect(m.attempt).toHaveBeenCalledTimes(11);
    vi.useRealTimers();
  });

  it('a network failure: answers stay, Not sent, and the resend uses the same id', async () => {
    m.attempt.mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR' }).mockResolvedValueOnce({ success: true, data: result() });
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />);
    await click('listening-option-q1-1');
    await click('listening-option-q2-1');
    await click('listening-submit');
    await flush();
    expect(q('listening-not-sent')?.textContent).toBe('states.notSent');
    await click('listening-submit');
    await flush();
    expect(m.attempt.mock.calls[1][1].attempt_id).toBe(m.attempt.mock.calls[0][1].attempt_id);
    expect(q('listening-result-q1')).not.toBeNull();
  });
});

describe('dictation', () => {
  const dict = practice({
    item_id: 'd/1',
    kind: 'dictation',
    ai_generated: false,
    questions: [],
    subtitles: [{ index: 1, start_ms: 0, end_ms: 5000, en: 'We ____ to the ____ in 1969.', zh: null }],
    blanks: [
      { blank: 1, cue: 1, start: 3, end: 7 },
      { blank: 2, cue: 1, start: 15, end: 19 },
    ],
    provenance: { source: 'NASA', license: 'public domain' },
  });

  it('a one-sentence dictation has no Previous or Next sentence', async () => {
    await render(<ListeningAnswering locale="zh" item={dict} band={null} audio={fakeAudio()} onGone={() => {}} onReload={() => {}} />);
    expect(q('listening-dictation-previous')).toBeNull();
    expect(q('listening-dictation-next')).toBeNull();
    expect(q('listening-dictation-play')).not.toBeNull();
  });

  it('an input over each blank, in order; the answers go without a band; a wrong blank shows what it should be', async () => {
    m.dictation.mockResolvedValue({
      success: true,
      data: result({
        results: [
          { blank: 1, text: 'went', correct: true, expected: 'went' },
          { blank: 2, text: 'mon', correct: false, expected: 'moon', note_zh: 'oo 读长音。' },
        ],
        charge: { status: 'free', remaining: '3.00' },
      }),
    });
    const audio = fakeAudio();
    await render(<ListeningAnswering locale="zh" item={dict} band={null} audio={audio} onGone={() => {}} onReload={() => {}} />);
    const line = q('listening-dictation-line-1')!;
    expect(line.textContent).toBe('We  to the  in 1969.');
    const b1 = q('listening-blank-1') as HTMLInputElement;
    expect(b1.getAttribute('aria-label')).toBe('listening.dictation.blank:{"n":1}');
    const inputs = Array.from(line.querySelectorAll('input')).map((i) => i.getAttribute('data-testid'));
    expect(inputs).toEqual(['listening-blank-1', 'listening-blank-2']);
    const set = (el: HTMLInputElement, v: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(true);
    // ❌ Until 2026-12-24 every blank had to be filled first; now one filled blank is enough.
    await act(async () => set(b1, 'went'));
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(false);
    await act(async () => set(q('listening-blank-2') as HTMLInputElement, 'mon'));
    await click('listening-submit');
    await flush();
    expect(m.dictation.mock.calls[0][1].answers).toEqual([
      { blank: 1, text: 'went' },
      { blank: 2, text: 'mon' },
    ]);
    expect(m.dictation.mock.calls[0][1]).not.toHaveProperty('band');
    expect(q('listening-blank-result-2')?.textContent).toContain('listening.dictation.expected:{"text":"moon"}');
    expect(q('listening-blank-result-2')?.textContent).toContain('oo 读长音。');
    expect(q('listening-blank-2')?.getAttribute('aria-label')).toContain('listening.dictation.expected');
    await click('listening-blank-result-2');
    expect(audio.playRange).toHaveBeenCalledWith(0, 5000);
  });

  it('the page: source at the bottom, no AI label, no AI content line, no level switch, speeds from 0.5×', async () => {
    m.item.mockResolvedValue({ success: true, data: dict });
    await render(<ListeningItemPage locale="zh" itemId="d/1" from="all" />);
    expect(q('listening-source')?.textContent).toBe('listening.source:{"title":"点咖啡","source":"NASA"}');
    expect(q('radio-aigc-label')).toBeNull();
    expect(q('listening-ai-content')).toBeNull();
    expect(q('listening-level-switch')).toBeNull();
    expect(q('listening-speed-0.5')).not.toBeNull();
    expect(q('listening-speed-1.25')).toBeNull();
    expect(q('listening-speed-0.75')?.getAttribute('aria-pressed')).toBe('true'); // opens at 0.75×
    expect(q('listening-captions')).toBeNull();
  });
});

describe('dictation redesign (PRD ruling 31)', () => {
  const ai = practice({
    item_id: 'd/2',
    kind: 'dictation',
    ai_generated: true,
    questions: [],
    subtitles: [
      { index: 1, start_ms: 0, end_ms: 2000, en: 'I take the ___ every morning.', zh: null },
      { index: 2, start_ms: 2000, end_ms: 4000, en: 'Today it was ____ again.', zh: null },
    ],
    blanks: [
      { blank: 1, cue: 1, start: 11, end: 14, hint: 'b' },
      { blank: 2, cue: 2, start: 13, end: 17, hint: 'l' },
    ],
    bank: ['late', 'bus', 'boss', 'lane'],
    provenance: null,
  });
  const set = (el: HTMLInputElement, v: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('one sentence at a time: Next shows and plays the next one, Play again repeats the current one', async () => {
    const audio = fakeAudio();
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={audio} onGone={() => {}} onReload={() => {}} />);
    expect(q('listening-dictation-line-1')).not.toBeNull();
    expect(q('listening-dictation-line-2')).toBeNull();
    await click('listening-dictation-play');
    expect(audio.playRange).toHaveBeenLastCalledWith(0, 2000);
    await click('listening-dictation-next');
    expect(q('listening-dictation-line-2')).not.toBeNull();
    expect(audio.playRange).toHaveBeenLastCalledWith(2000, 4000);
    expect(q('listening-dictation-next')).toBeNull();
    expect(q('listening-dictation-progress')?.textContent).toBe('listening.dictation.sentenceOf:{"n":2,"total":2}');
  });

  it('Previous goes back a sentence, plays it and highlights it (user test 2026-12-24)', async () => {
    const audio = fakeAudio();
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={audio} onGone={() => {}} onReload={() => {}} />);
    // ❌ Until 2026-12-24 evening Previous was hidden on sentence 1; now it is there, disabled.
    expect((q('listening-dictation-previous') as HTMLButtonElement).disabled).toBe(true);
    expect(q('listening-dictation-line-1')?.getAttribute('aria-current')).toBe('true');
    await click('listening-dictation-next');
    expect(q('listening-dictation-line-2')?.getAttribute('aria-current')).toBe('true');
    expect(q('listening-dictation-line-1')?.getAttribute('aria-current')).toBeNull();
    expect((q('listening-dictation-previous') as HTMLButtonElement).disabled).toBe(false);
    await click('listening-dictation-previous');
    expect(audio.playRange).toHaveBeenLastCalledWith(0, 2000);
    expect(q('listening-dictation-line-1')?.getAttribute('aria-current')).toBe('true');
    expect(q('listening-dictation-line-2')).not.toBeNull();
    expect(q('listening-dictation-progress')?.textContent).toBe('listening.dictation.sentenceOf:{"n":1,"total":2}');
    expect(q('listening-dictation-next')).not.toBeNull();
    await click('listening-dictation-play');
    expect(audio.playRange).toHaveBeenLastCalledWith(0, 2000);
  });

  it('the main player moves the sentences: each one it reaches shows and is highlighted, a blank in sentence 2 can be filled (#404 review)', async () => {
    m.check.mockResolvedValue({ success: true, data: { blank: 1, correct: true } });
    const noBlankFirst = practice({
      ...ai,
      blanks: [{ blank: 1, cue: 2, start: 13, end: 17, hint: 'l' }],
      bank: ['late', 'lane'],
    });
    const props = { locale: 'zh' as const, item: noBlankFirst, band: null, onGone: () => {}, onReload: () => {} };
    await render(<ListeningAnswering {...props} audio={fakeAudio()} />);
    expect(q('listening-dictation-line-2')).toBeNull();
    expect(q('listening-fill-one')?.textContent).toBe('listening.dictation.fillOne');
    await render(<ListeningAnswering {...props} audio={fakeAudio({ playing: true, positionMs: 2500 })} />);
    expect(q('listening-dictation-line-2')?.getAttribute('aria-current')).toBe('true');
    expect(q('listening-dictation-line-1')?.getAttribute('aria-current')).toBeNull();
    expect(q('listening-dictation-progress')?.textContent).toBe('listening.dictation.sentenceOf:{"n":2,"total":2}');
    await render(<ListeningAnswering {...props} audio={fakeAudio({ playing: false, positionMs: 4000 })} />);
    expect(q('listening-dictation-line-2')).not.toBeNull();
    await click('listening-bank-late');
    await flush();
    expect(q('listening-blank-1')?.textContent).toBe('late');
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(false);
    expect(q('listening-fill-one')).toBeNull();
  });

  it('one sentence playing (Previous / Next / Play again) does not move the highlight past it', async () => {
    const props = { locale: 'zh' as const, item: ai, band: null, onGone: () => {}, onReload: () => {} };
    await render(<ListeningAnswering {...props} audio={fakeAudio()} />);
    await render(<ListeningAnswering {...props} audio={fakeAudio({ playing: true, rangePlaying: true, positionMs: 2050 })} />);
    expect(q('listening-dictation-line-1')?.getAttribute('aria-current')).toBe('true');
    expect(q('listening-dictation-line-2')).toBeNull();
  });

  it('can be sent once one blank is filled; an empty blank goes as "" (user test 2026-12-24)', async () => {
    m.check.mockResolvedValue({ success: true, data: { blank: 1, correct: true } });
    m.dictation.mockResolvedValue({ success: true, data: result({ results: [], charge: { status: 'free', remaining: '3.00' } }) });
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={fakeAudio()} onGone={() => {}} onReload={() => {}} />);
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(true);
    await click('listening-bank-bus');
    await flush();
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(false);
    await click('listening-submit');
    await flush();
    expect(m.dictation.mock.calls.at(-1)![1].answers).toEqual([
      { blank: 1, text: 'bus' },
      { blank: 2, text: '' },
    ]);
  });

  it('word bank by default: a tap fills the blank, it is checked at once, and the answers can be sent', async () => {
    m.check.mockResolvedValue({ success: true, data: { blank: 1, correct: true } });
    m.dictation.mockResolvedValue({ success: true, data: result({ results: [], charge: { status: 'free', remaining: '3.00' } }) });
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={fakeAudio()} onGone={() => {}} onReload={() => {}} />);
    expect(q('listening-word-bank')).not.toBeNull();
    await click('listening-bank-bus');
    await flush();
    expect(q('listening-blank-1')?.textContent).toBe('bus');
    expect(m.check).toHaveBeenCalledWith('d/2', { blank: 1, text: 'bus' });
    expect(q('listening-blank-ok-1')).not.toBeNull();
    await click('listening-dictation-next');
    m.check.mockResolvedValue({ success: true, data: { blank: 2, correct: false } });
    await click('listening-bank-lane');
    await flush();
    expect(q('listening-blank-no-2')).not.toBeNull();
    expect((q('listening-submit') as HTMLButtonElement).disabled).toBe(false);
    await click('listening-submit');
    await flush();
    expect(m.dictation.mock.calls.at(-1)![1].answers).toEqual([
      { blank: 1, text: 'bus' },
      { blank: 2, text: 'lane' },
    ]);
  });

  it('a used word is greyed out and cannot fill a second blank; unused words stay open', async () => {
    m.check.mockResolvedValue({ success: true, data: { blank: 1, correct: true } });
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={fakeAudio()} onGone={() => {}} onReload={() => {}} />);
    await click('listening-bank-bus');
    await flush();
    await click('listening-dictation-next');
    expect((q('listening-bank-bus') as HTMLButtonElement).disabled).toBe(true);
    await click('listening-bank-bus');
    expect(q('listening-blank-2')?.textContent).not.toBe('bus');
    expect((q('listening-bank-late') as HTMLButtonElement).disabled).toBe(false);
  });

  it('Try again starts over at sentence 1, with Next back and no old check marks (#402 review)', async () => {
    const audio = fakeAudio();
    m.check.mockResolvedValue({ success: true, data: { blank: 1, correct: true } });
    m.dictation.mockResolvedValue({
      success: true,
      data: result({
        results: [
          { blank: 1, text: 'bus', correct: true, answer: 'bus' },
          { blank: 2, text: 'lane', correct: false, answer: 'late' },
        ] as never,
        charge: { status: 'free', remaining: '3.00' },
      }),
    });
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={audio} onGone={() => {}} onReload={() => {}} />);
    await click('listening-bank-bus');
    await flush();
    expect(q('listening-blank-ok-1')).not.toBeNull();
    await click('listening-dictation-next');
    await click('listening-bank-lane');
    await flush();
    await click('listening-submit');
    await flush();
    expect(q('listening-dictation-line-2')).not.toBeNull();
    await click('listening-try-again');
    await flush();
    expect(q('listening-dictation-line-1')).not.toBeNull();
    expect(q('listening-dictation-line-2')).toBeNull();
    expect(q('listening-dictation-next')).not.toBeNull();
    expect(q('listening-blank-ok-1')).toBeNull();
    await click('listening-dictation-play');
    expect(audio.playRange).toHaveBeenLastCalledWith(0, 2000);
  });

  it('typing instead: the first letter is the hint, and the blank is checked when the box is left', async () => {
    m.check.mockResolvedValue({ success: true, data: { blank: 1, correct: false } });
    await render(<ListeningAnswering locale="zh" item={ai} band={null} audio={fakeAudio()} onGone={() => {}} onReload={() => {}} />);
    await click('listening-dictation-mode');
    expect(q('listening-word-bank')).toBeNull();
    const b1 = q('listening-blank-1') as HTMLInputElement;
    expect(b1.placeholder).toBe('b…');
    await act(async () => set(b1, 'boss'));
    await act(async () => {
      b1.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    await flush();
    expect(m.check).toHaveBeenCalledWith('d/2', { blank: 1, text: 'boss' });
    expect(q('listening-blank-no-1')).not.toBeNull();
    await act(async () => set(b1, 'bus'));
    expect(q('listening-blank-no-1')).toBeNull(); // an edit clears the old check
  });

  it('an AI-read dictation carries the AI label and the AI content line', async () => {
    m.item.mockResolvedValue({ success: true, data: ai });
    await render(<ListeningItemPage locale="zh" itemId="d/2" from="all" />);
    expect(q('radio-aigc-label')).not.toBeNull();
    expect(q('listening-ai-content')).not.toBeNull();
    expect(q('listening-source')).toBeNull();
  });
});

describe('the practice page', () => {
  it('back to the tab it came from; title, level, AI label, captions, words, questions, AI content', async () => {
    m.item.mockResolvedValue({ success: true, data: practice() });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="all" />);
    expect(m.item).toHaveBeenCalledTimes(1);
    expect(m.item).toHaveBeenCalledWith('2026-12-23/sd-01', 'B1');
    expect(container.querySelector('a[href="/zh/listening/all"]')).not.toBeNull();
    expect(q('radio-title')?.textContent).toBe('点咖啡');
    expect(q('listening-level-switch')?.textContent).toBe('B1');
    expect(q('radio-aigc-label')?.textContent).toBe('listening.player.aigcLabel');
    expect(q('listening-speed-0.5')).toBeNull();
    expect(q('listening-caption-1')?.textContent).toBe('Can I get a latte?');
    await click('listening-captions-chinese');
    expect(q('listening-caption-1')?.textContent).toContain('我能要一杯拿铁吗？');
    await click('listening-captions-toggle');
    expect(q('listening-caption-1')).toBeNull();
    expect(q('listening-captions-toggle')?.textContent).toBe('listening.captions.show');
    expect(q('listening-question-q1')).not.toBeNull();
    expect(q('listening-ai-content')?.textContent).toBe('listening.aiContent');
  });

  it('picking the level that was asked for but not served asks again and shows it (KAZI-1738)', async () => {
    // Asked for C1, served B2 (no C1 version yet): the switch shows B2. Picking C1 must ask again, not wait.
    window.localStorage.clear();
    m.home.mockResolvedValue({ success: true, data: { default_band: 'C1', band_source: 'x', aigc_label: true } });
    m.item.mockResolvedValueOnce({ success: true, data: practice({ band_served: 'B2' }) });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="all" />);
    expect(m.item).toHaveBeenLastCalledWith('2026-12-23/sd-01', 'C1');
    expect(q('listening-level-switch')?.textContent).toBe('B2');
    m.item.mockResolvedValueOnce({ success: true, data: practice({ band_served: 'C1' }) });
    await click('listening-level-switch');
    await click('listening-level-C1');
    await flush();
    expect(m.item).toHaveBeenCalledTimes(2);
    expect(m.item).toHaveBeenLastCalledWith('2026-12-23/sd-01', 'C1');
    expect(q('listening-level-switch')?.textContent).toBe('C1');
  });

  it('picking another level asks once, at that level, and shows it', async () => {
    window.localStorage.clear();
    m.item.mockResolvedValueOnce({ success: true, data: practice() });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="all" />);
    m.item.mockResolvedValueOnce({ success: true, data: practice({ band_served: 'C1' }) });
    await click('listening-level-switch');
    await click('listening-level-C1');
    await flush();
    expect(m.item).toHaveBeenCalledTimes(2);
    expect(m.item).toHaveBeenLastCalledWith('2026-12-23/sd-01', 'C1');
    expect(q('listening-level-switch')?.textContent).toBe('C1');
  });

  it('where the server says no AI label, none; when GET home fails, the label shows', async () => {
    m.home.mockResolvedValue({ success: true, data: { default_band: 'B1', band_source: 'x', aigc_label: false } });
    m.item.mockResolvedValue({ success: true, data: practice() });
    await render(<ListeningItemPage locale="en" itemId="2026-12-23/sd-01" from="recommended" />);
    expect(q('radio-aigc-label')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    forgetListeningHome();
    m.home.mockResolvedValue({ success: false, errorCode: 'NETWORK_ERROR' });
    await render(<ListeningItemPage locale="en" itemId="2026-12-23/sd-01" from="recommended" />);
    expect(q('radio-aigc-label')).not.toBeNull();
  });

  it('the first play of the page plays the Morse "AI" first and sends play', async () => {
    m.item.mockResolvedValue({ success: true, data: practice() });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    const plays = vi.mocked(HTMLMediaElement.prototype.play);
    await click('listening-play');
    expect(m.event).toHaveBeenCalledWith(expect.objectContaining({ item_id: '2026-12-23/sd-01', kind: 'play', band: 'B1' }));
    expect((plays.mock.contexts[0] as HTMLAudioElement).src).toContain('/audio/aigc-ai-morse.wav');
  });

  it('a gone practice: back where the user came from, with itemGone', async () => {
    m.item.mockResolvedValue({ success: false, status: 409, errorCode: 'fl_item_not_found' });
    await render(<ListeningItemPage locale="zh" itemId="x/1" from="history" />);
    expect(m.toast).toHaveBeenCalledWith('listening.itemGone');
    expect(m.replace).toHaveBeenCalledWith('/zh/listening/history');
  });

  it('words: add, then a tap removes with a toast; a full list says so', async () => {
    m.item.mockResolvedValue({ success: true, data: practice() });
    m.vocabAdd.mockResolvedValueOnce({ success: true, data: { vocab_id: 7, term: 'latte' } });
    m.vocabDel.mockResolvedValue({ success: true });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    const word = () => q('listening-word-latte')!;
    expect(word().getAttribute('aria-label')).toBe('listening.words.add');
    await click('listening-word-latte');
    await flush();
    expect(m.vocabAdd).toHaveBeenCalledWith({ item_id: '2026-12-23/sd-01', term: 'latte' });
    expect(word().textContent).toBe('listening.words.added');
    await click('listening-word-latte');
    await flush();
    expect(m.vocabDel).toHaveBeenCalledWith(7);
    expect(m.toast).toHaveBeenCalledWith('listening.words.removed');
    m.vocabAdd.mockResolvedValueOnce({ success: false, status: 409, errorCode: 'fl_vocab_full' });
    await click('listening-word-latte');
    await flush();
    expect(m.toast).toHaveBeenCalledWith('listening.words.full', 'error');
  });

  it('a quote: kind and date as the title, the quote, its source, no questions, no level switch', async () => {
    m.item.mockResolvedValue({
      success: true,
      data: practice({
        item_id: 'q/1',
        kind: 'daily_quote',
        title_zh: null,
        title_en: null,
        questions: [],
        quote: { en: 'Well begun is half done.', zh: '良好的开端是成功的一半。' },
        attribution: { author: 'Aristotle', work: 'Politics', form: 'adapted' },
      }),
    });
    await render(<ListeningItemPage locale="en" itemId="q/1" from="recommended" />);
    expect(q('radio-title')?.textContent).toBe('listening.kind.quote · December 23, 2026');
    expect(q('listening-quote')?.textContent).toBe('Well begun is half done.');
    await click('listening-captions-chinese');
    expect(q('listening-quote')?.textContent).toContain('良好的开端是成功的一半。');
    expect(q('listening-quote-source')?.textContent).toBe('listening.attribution.adapted Aristotle, Politics');
    expect(q('listening-answering')).toBeNull();
    expect(q('listening-level-switch')).toBeNull();
    expect(q('listening-ai-content')).not.toBeNull();
  });

  it('a quote: lines that read the quote again are left out of the caption list; the explanation stays', async () => {
    const line = (index: number, en: string) => ({ index, start_ms: index * 1000, end_ms: index * 1000 + 999, en, zh: null });
    m.item.mockResolvedValue({
      success: true,
      data: practice({
        item_id: 'q/2',
        kind: 'daily_quote',
        questions: [],
        quote: { en: 'Well begun is half done.', zh: null },
        attribution: { author: 'Aristotle', work: 'Politics', form: 'adapted' },
        subtitles: [
          line(1, 'Well begun is half done.'),
          line(2, 'Well begun is half done.'),
          line(3, 'A good start makes the rest easier.'),
          line(4, 'well begun is half done'),
          line(5, '“Well begun is half done.”'),
          line(6, '"Well begun is half done."'),
          line(7, '‘Well begun is half done.’'),
        ],
      }),
    });
    await render(<ListeningItemPage locale="en" itemId="q/2" from="recommended" />);
    const listed = Array.from(container.querySelectorAll('[data-testid^="listening-caption-"]'))
      .map((e) => e.getAttribute('data-testid'))
      .filter((id) => /listening-caption-\d+$/.test(id ?? ''));
    expect(listed).toEqual(['listening-caption-3']);
  });
});

describe('#396 review', () => {
  const noop = () => {};
  const plays = () => vi.mocked(HTMLMediaElement.prototype.play).mock.contexts as HTMLAudioElement[];
  const noLabel = () =>
    m.home.mockResolvedValue({ success: true, data: { default_band: 'B1', band_source: 'x', aigc_label: false } });

  it('P2-1: once the page asks again and the check is finished, its result shows, with no remount', async () => {
    await render(
      <ListeningAnswering locale="zh" item={practice({ attempt_pending: true })} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />
    );
    expect(q('listening-attempt-pending')).not.toBeNull();
    await render(
      <ListeningAnswering locale="zh" item={practice({ attempt_pending: false, last_attempt: result() })} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />
    );
    expect(q('listening-attempt-pending')).toBeNull();
    expect(q('listening-result-q1')).not.toBeNull();
  });

  it('P2-2: ages 14 to 17, the answer’s message where the action was: opening, checking, playing', async () => {
    const pause = (code: string) => ({ success: false, status: 403, errorCode: code, error: `msg:${code}` });
    m.item.mockResolvedValue(pause('fl_rest_time'));
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    expect(q('listening-item-paused')?.textContent).toBe('msg:fl_rest_time');
    expect(q('listening-item-error')).toBeNull();

    act(() => root.unmount());
    root = createRoot(container);
    m.attempt.mockResolvedValue(pause('fl_daily_time_used'));
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />);
    await click('listening-option-q1-1');
    await click('listening-option-q2-1');
    await click('listening-submit');
    await flush();
    expect(q('listening-check-paused')?.textContent).toBe('msg:fl_daily_time_used');
    expect(q('listening-not-sent')).toBeNull();

    act(() => root.unmount());
    root = createRoot(container);
    noLabel();
    forgetListeningHome();
    m.item.mockResolvedValue({ success: true, data: practice() });
    m.event.mockResolvedValue(pause('fl_rest_time'));
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    await click('listening-play');
    await flush();
    expect(q('listening-play-paused')?.textContent).toBe('msg:fl_rest_time');
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('P2-3: an attempt id is always a lower-case UUID; invalid ⇒ one new id once; wrong kind ⇒ logged, no resend', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(uuidV4FromRandom()).toMatch(uuid);
    const send = vi
      .fn()
      .mockResolvedValueOnce({ success: false, status: 422, errorCode: 'fl_attempt_id_invalid' })
      .mockResolvedValueOnce({ success: false, status: 422, errorCode: 'fl_attempt_id_invalid' });
    const out = await checkAnswers('bad', send, async () => {});
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).toMatch(uuid);
    expect(out.kind).toBe('failed');
    const wrong = vi.fn().mockResolvedValue({ success: false, status: 422, errorCode: 'fl_wrong_kind' });
    expect(await checkAnswers(uuidV4FromRandom(), wrong, async () => {})).toEqual({ kind: 'wrongKind' });
    expect(wrong).toHaveBeenCalledTimes(1);
    m.attempt.mockResolvedValue({ success: false, status: 422, errorCode: 'fl_wrong_kind' });
    await render(<ListeningAnswering locale="zh" item={practice()} band="B1" audio={fakeAudio()} onGone={noop} onReload={noop} />);
    await click('listening-option-q1-1');
    await click('listening-option-q2-1');
    await click('listening-submit');
    await flush();
    expect(q('listening-answer-error')).not.toBeNull();
  });

  it('P2-4: an expired audio link: asked for once more, same position and speed; failing again ⇒ the audio error', async () => {
    noLabel();
    m.item
      .mockResolvedValueOnce({ success: true, data: practice() })
      .mockResolvedValueOnce({ success: true, data: practice({ audio_url: 'https://cdn.example/fresh.mp3' }) })
      .mockResolvedValueOnce({ success: true, data: practice({ audio_url: null }) });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    await click('listening-speed-1.25');
    await click('listening-play');
    const el = plays()[plays().length - 1];
    el.currentTime = 3;
    await act(async () => {
      el.dispatchEvent(new Event('error'));
    });
    await flush();
    expect(m.item).toHaveBeenCalledTimes(2);
    expect(el.src).toBe('https://cdn.example/fresh.mp3');
    const before = plays().length;
    await act(async () => {
      el.dispatchEvent(new Event('loadedmetadata'));
    });
    expect(el.playbackRate).toBe(1.25);
    expect(plays().length).toBe(before + 1);
    expect(q('listening-audio-error')).toBeNull();
    await act(async () => {
      el.dispatchEvent(new Event('error'));
    });
    await flush();
    expect(q('listening-audio-error')).not.toBeNull();
  });

  it('P2-5: Pause during the Morse pauses it; Play resumes it; the audio follows only after it ends', async () => {
    m.item.mockResolvedValue({ success: true, data: practice() });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    await click('listening-play');
    const morse = plays()[0];
    expect(morse.src).toContain('/audio/aigc-ai-morse.wav');
    await click('listening-play');
    expect(vi.mocked(HTMLMediaElement.prototype.pause).mock.contexts).toContain(morse);
    // Paused: the button offers Play again, and the audio has not started.
    expect(q('listening-play')?.getAttribute('aria-label')).toBe('listening.player.play');
    expect(plays().filter((e) => e !== morse)).toHaveLength(0);
    await click('listening-play');
    expect(plays().filter((e) => e === morse)).toHaveLength(2);
    await act(async () => {
      morse.dispatchEvent(new Event('ended'));
    });
    expect(plays().filter((e) => e !== morse)).toHaveLength(1);
  });

  it('#398 review: Pause before the Morse loads does not skip it', async () => {
    m.item.mockResolvedValue({ success: true, data: practice() });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="recommended" />);
    let reject: (e: Error) => void = () => {};
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
      () => new Promise<void>((_, rj) => (reject = rj)),
    );
    await click('listening-play');
    const morse = plays()[0];
    await click('listening-play');
    // The pending play() is rejected by the pause: not "the Morse ended".
    await act(async () => {
      reject(new Error('AbortError'));
    });
    expect(plays().filter((e) => e !== morse)).toHaveLength(0);
    expect(q('listening-play')?.getAttribute('aria-label')).toBe('listening.player.play');
    await click('listening-play');
    expect(plays().filter((e) => e === morse)).toHaveLength(2);
    expect(plays().filter((e) => e !== morse)).toHaveLength(0);
    await act(async () => {
      morse.dispatchEvent(new Event('ended'));
    });
    expect(plays().filter((e) => e !== morse)).toHaveLength(1);
  });

  it('not blocking: opened from All at the card’s level, and asked for once', async () => {
    m.item.mockResolvedValue({ success: true, data: practice({ band_served: 'B2' }) });
    await render(<ListeningItemPage locale="zh" itemId="2026-12-23/sd-01" from="all" initialBand="B2" />);
    expect(m.item).toHaveBeenCalledTimes(1);
    expect(m.item).toHaveBeenCalledWith('2026-12-23/sd-01', 'B2');
    expect(listeningItemHref('zh', 'a/1', 'all', 'B2')).toBe('/zh/listening/item/a/1?from=all&band=B2');
  });
});
