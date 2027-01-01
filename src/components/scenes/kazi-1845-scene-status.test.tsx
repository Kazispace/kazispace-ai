/**
 * @vitest-environment jsdom
 *
 * KAZI-1845 — the scene screen says what is happening (kazispace-ui scenario-english.md, The status line), Done
 * takes effect at once in hands-free talk, and End turns the hands-free microphone off with the tap.
 *
 * The microphones, the sentence player and the uploader are stand-ins the test drives.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  consented: vi.fn(),
  progress: vi.fn(),
  tap: { open: vi.fn(), done: vi.fn(), cancel: vi.fn() },
  hf: {
    onPiece: null as null | ((seq: number, audio: Blob, ms: number, mime: string) => void),
    onFinal: null as null | ((seq: number, audio: Blob, ms: number, mime: string) => void),
    open: vi.fn(),
    done: vi.fn(),
    stop: vi.fn(),
    hasSpeech: vi.fn(),
    state: 'idle',
    heard: false,
    level: 0,
  },
  holdAuto: false,
  tapFinal: null as null | ((seq: number, audio: Blob, ms: number) => void),
  release: [] as ((v: unknown) => void)[],
  player: { onDone: null as null | (() => void), pause: vi.fn(), playing: true },
  autoAnswers: [] as unknown[],
  finalAnswers: [] as unknown[],
  uploads: [] as { autos: number[]; finishes: number; stopped: boolean }[],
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
vi.mock('@/lib/scenario/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/scenario/api')>()),
  sendScenarioEnd: vi.fn(),
  getScenarioProgress: m.progress,
  postScenarioEvents: vi.fn(),
}));
vi.mock('@/hooks/use-live-mic', () => ({
  useLiveMic: ({ onFinal }: { onFinal: (seq: number, audio: Blob, ms: number) => void }) => {
    m.tapFinal = onFinal;
    return { state: 'idle', level: 0, secondsLeft: null, open: m.tap.open, done: m.tap.done, cancel: m.tap.cancel };
  },
}));
vi.mock('@/hooks/use-hands-free-mic', () => ({
  useHandsFreeMic: ({ onPiece, onFinal }: { onPiece: typeof m.hf.onPiece; onFinal: typeof m.hf.onFinal }) => {
    m.hf.onPiece = onPiece;
    m.hf.onFinal = onFinal;
    return { state: m.hf.state, level: m.hf.level, heard: m.hf.heard, secondsLeft: null, open: m.hf.open, done: m.hf.done, stop: m.hf.stop, cancel: () => false, hasSpeech: m.hf.hasSpeech };
  },
}));
vi.mock('@/hooks/use-sentence-player', () => ({
  useSentencePlayer: ({ sentences, onDone }: { sentences: { text: string }[]; onDone: () => void }) => {
    m.player.onDone = onDone;
    return { index: Math.max(0, sentences.length - 1), done: !m.player.playing, playing: m.player.playing, pause: m.player.pause, play: vi.fn(), repeat: vi.fn() };
  },
}));
vi.mock('@/lib/radio/live-uploader', () => ({
  LiveTurnUpload: class {
    rec: { autos: number[]; finishes: number; stopped: boolean };
    finishing = false;
    constructor() {
      this.rec = { autos: [], finishes: 0, stopped: false };
      m.uploads.push(this.rec);
    }
    addPiece() {}
    addAutoPiece(seq: number) {
      this.rec.autos.push(seq);
      if (m.holdAuto) return new Promise((r) => m.release.push(r));
      return Promise.resolve(m.autoAnswers.shift());
    }
    stop() {
      this.rec.stopped = true;
    }
    finish() {
      this.rec.finishes += 1;
      this.finishing = true;
      return Promise.resolve(m.finalAnswers.shift());
    }
  },
}));
vi.mock('@/lib/radio/live-session', () => ({ liveAudioElement: () => null, liveMicDenied: () => Promise.resolve(false) }));
vi.mock('@/lib/scenario/session', async (orig) => ({
  ...(await orig<typeof import('@/lib/scenario/session')>()),
  sceneMicConsented: m.consented,
  setSceneMicConsented: vi.fn(),
}));
vi.mock('@/lib/telegram', () => ({ isTelegramWebApp: () => false, getTelegramWebApp: () => null }));

import { SceneScreen } from '@/components/scenes/scene-screen';
import { orbLevel } from '@/components/scenes/scene-voice-orb';
import { HANDS_FREE_OPEN_DELAY_MS } from '@/lib/scenario/hands-free';
import { setStartedScene } from '@/lib/scenario/session';
import { setVoiceSettings, VOICE_SETTINGS_KEY } from '@/lib/voice/settings';
import type { ScenarioCard, ScenarioSession, ScenarioTurn } from '@/types/scenario';

const CARD: ScenarioCard = {
  key: 'team_meeting_b1',
  title_zh: '工作会议',
  title_en: 'A work meeting',
  level: 'b1',
  can_do: 'Can agree what to do.',
  role_name: 'your colleague',
  learner_role: 'You are on the same project.',
  goals: [{ key: 'propose', text: '提出一个时间' }],
  target_expressions: [{ text: 'How about ...', goal: 'propose' }],
  turns_max: 10,
};
const session = (handsFree: boolean | null): ScenarioSession => ({
  session_id: 'ss1',
  status: 'talking',
  card: CARD,
  opening: [{ seq: 1, clip_id: 'o1', text: 'Hi, thanks for joining.', audio_url: 'https://a/o1.mp3' }],
  limits: { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20, ...(handsFree === null ? {} : { hands_free: handsFree }) },
});
const ok = <T,>(data: T, status = 200) => ({ success: true, status, data });
const reply = (over: Partial<ScenarioTurn> = {}): ScenarioTurn => ({
  turn_id: 't1',
  turn_no: 1,
  kind: 'reply',
  notice: null,
  segments: [{ seq: 1, text: 'Wednesday works.', audio_url: 'https://a/r1.mp3', pending: false }],
  final: false,
  used_chinese: false,
  suggest: null,
  ...over,
});

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const phase = () => q('scene-screen')?.getAttribute('data-phase');

async function mount(handsFree: boolean | null = true) {
  setStartedScene({ session: session(handsFree), lastResult: null });
  await act(async () => root.render(<SceneScreen locale="zh" />));
  await settle();
}
/** The role's lines finish, and the hands-free delay passes. */
async function played() {
  m.player.playing = false;
  await act(async () => m.player.onDone?.());
  await wait(HANDS_FREE_OPEN_DELAY_MS + 50);
}
const piece = (seq: number) => act(async () => m.hf.onPiece?.(seq, new Blob(['x']), 2000, 'audio/webm'));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  window.localStorage.clear();
  window.localStorage.setItem('kazi.scenes.handsFree', '1'); // the user turned the switch on
  vi.clearAllMocks();
  m.consented.mockReturnValue(true);
  m.hf.open.mockResolvedValue('ok');
  m.tap.open.mockResolvedValue('ok');
  m.hf.hasSpeech.mockReturnValue(false);
  m.hf.done.mockReturnValue(true);
  m.progress.mockResolvedValue({ success: true, status: 200, data: { checked_through_turn: 1, goals: { propose: false }, task_done: false, retry_after_ms: null } });
  m.player.playing = true;
  m.autoAnswers.length = 0;
  m.finalAnswers.length = 0;
  m.uploads.length = 0;
  m.hf.heard = false;
  m.hf.level = 0;
  m.holdAuto = false;
  m.release.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.localStorage.removeItem(VOICE_SETTINGS_KEY);
});

const status = () => q('scene-status')?.getAttribute('data-status') ?? null;
const rerender = () => act(async () => root.render(<SceneScreen locale="zh" />));

describe('KAZI-1845 the status line', () => {
  it('hands-free: role speaking, listening, hearing, checking, still listening, thinking', async () => {
    await mount();
    expect(status()).toBe('roleSpeakingAuto');
    await played();
    expect(status()).toBe('listening');
    expect(q('scene-status')?.textContent).toBe('scenes.status.listening');

    m.hf.heard = true;
    m.hf.level = 0.11;
    await rerender();
    expect(status()).toBe('hearing');
    // the orb shows the same state and moves with the microphone's level; it is decoration, the words are the status
    const orb = q('scene-voice-orb') as HTMLElement;
    expect(orb.getAttribute('data-state')).toBe('hearing');
    expect(orb.getAttribute('aria-hidden')).toBe('true');
    expect(orb.style.getPropertyValue('--lvl')).toBe('0.5');
    expect(q('scene-status')?.getAttribute('role')).toBe('status');
    // the orb sits beside the microphone, after it in the same row; the words stay above
    expect(orb.parentElement?.contains(q('scene-mic'))).toBe(true);
    expect(orb.parentElement?.contains(q('scene-status'))).toBe(false);
    expect(q('scene-mic')!.compareDocumentPosition(orb) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // hands-free has no "recording 0:05" pill
    expect(q('radio-listening-indicator')).toBeNull();

    // a piece is cut and sent: until its answer is back the line says it is being checked
    m.hf.heard = false;
    m.holdAuto = true;
    await piece(1);
    expect(status()).toBe('checking');
    await act(async () => m.release.shift()?.(ok({ received: 1 }, 202)));
    await settle();
    expect(status()).toBe('stillListening');

    // speech again wins over a check that is still running
    await piece(2);
    m.hf.heard = true;
    await rerender();
    expect(status()).toBe('hearing');
  });

  it('hands-free: Done shows the turn as sent at once, before the recorder hands over the last piece', async () => {
    await mount();
    await played();
    m.holdAuto = true;
    await piece(1);
    expect(status()).toBe('checking');
    await act(async () => q('scene-mic')?.click());
    expect(m.hf.done).toHaveBeenCalledTimes(1);
    expect(phase()).toBe('waiting');
    expect(status()).toBe('thinking');
    // the switch cannot be flipped while the answer is on its way
    expect((q('scene-hands-free-toggle') as HTMLButtonElement).disabled).toBe(true);
    // the last piece arrives and is sent; the answer ends the turn
    m.finalAnswers.push(ok(reply()));
    m.player.playing = true;
    await act(async () => m.hf.onFinal?.(2, new Blob(['y']), 900, 'audio/webm'));
    await settle();
    expect(m.uploads[0].finishes).toBe(1);
    expect(phase()).toBe('talk');
    expect(status()).toBe('roleSpeakingAuto');
    // the check that was still running answers late: nothing changes
    await act(async () => m.release.shift()?.(ok({ received: 1 }, 202)));
    await settle();
    expect(phase()).toBe('talk');
  });

  it('Done while a piece is still being read: that piece being refused late does not take the turn away', async () => {
    // Browser test, 2027-01-01: the last piece took the turn, and the server then refused the piece whose
    // check was still running (`422`: its pieces were already taken). That is not the turn's answer.
    await mount();
    await played();
    m.holdAuto = true;
    await piece(1);
    await act(async () => q('scene-mic')?.click());
    let answer: (v: unknown) => void = () => undefined;
    m.finalAnswers.push(new Promise((r) => (answer = r)));
    await act(async () => m.hf.onFinal?.(2, new Blob(['y']), 900, 'audio/webm'));
    await act(async () => m.release.shift()?.({ success: false, status: 422, errorCode: 'scenario_chunks_missing' }));
    await settle();
    expect(m.replace).not.toHaveBeenCalled(); // not sent back to the scene list
    expect(phase()).toBe('waiting');
    m.player.playing = true;
    await act(async () => answer(ok(reply())));
    await settle();
    expect(phase()).toBe('talk');
    expect(status()).toBe('roleSpeakingAuto');
    expect(container.textContent).toContain('Wednesday works.');
  });

  it('Done with nothing being recorded (an answer arrived in the same moment) does not leave the screen waiting', async () => {
    await mount();
    await played();
    m.hf.done.mockReturnValue(false);
    await act(async () => q('scene-mic')?.click());
    expect(phase()).toBe('recording');
  });

  it('the newest line is scrolled into view', async () => {
    await mount();
    const box = q('scene-talk-box') as HTMLElement;
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 900 });
    const to = vi.fn();
    box.scrollTo = to as unknown as typeof box.scrollTo;
    await played();
    m.finalAnswers.push(ok(reply()));
    m.player.playing = true;
    await act(async () => m.hf.onFinal?.(1, new Blob(['y']), 900, 'audio/webm'));
    await settle();
    expect(to).toHaveBeenLastCalledWith({ top: 900, behavior: 'smooth' });
  });

  it('a user who scrolled up to reread is not pulled back down; back at the end, the talk follows again', async () => {
    await mount();
    const box = q('scene-talk-box') as HTMLElement;
    let top = 0;
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 900 });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 300 });
    Object.defineProperty(box, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = v) });
    const to = vi.fn();
    box.scrollTo = to as unknown as typeof box.scrollTo;
    const userScrolls = (v: number) =>
      act(async () => {
        box.dispatchEvent(new Event('wheel', { bubbles: true }));
        top = v;
        box.dispatchEvent(new Event('scroll', { bubbles: true }));
      });
    await userScrolls(100); // 500px from the end
    to.mockClear();
    await played(); // the microphone opens: the foot of the screen changes
    m.finalAnswers.push(ok(reply()));
    m.player.playing = true;
    await act(async () => m.hf.onFinal?.(1, new Blob(['y']), 900, 'audio/webm'));
    await settle();
    expect(to).not.toHaveBeenCalled();

    await userScrolls(560); // 40px from the end: near enough
    m.player.playing = false;
    await act(async () => m.player.onDone?.());
    await wait(HANDS_FREE_OPEN_DELAY_MS + 50);
    expect(to).toHaveBeenLastCalledWith({ top: 900, behavior: 'smooth' });
    // our own scroll on its way (still 300px from the end) is not read as the user scrolling up
    to.mockClear();
    top = 300;
    await act(async () => box.dispatchEvent(new Event('scroll', { bubbles: true })));
    m.finalAnswers.push(ok(reply({ turn_id: 't2', turn_no: 2 })));
    m.player.playing = true;
    await act(async () => m.hf.onFinal?.(1, new Blob(['y']), 900, 'audio/webm'));
    await settle();
    expect(to).toHaveBeenCalled();
  });

  it('a keyboard or screen-reader user who moved up is not pulled back down either', async () => {
    // #452 R1: at the end already, nothing scrolls, so the screen must not wait for a scroll of its own that never comes.
    await mount();
    const box = q('scene-talk-box') as HTMLElement;
    let top = 600;
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 900 });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 300 });
    Object.defineProperty(box, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = v) });
    const to = vi.fn();
    box.scrollTo = to as unknown as typeof box.scrollTo;
    await played(); // a phase change at the end: no scroll is started
    expect(to).not.toHaveBeenCalled();
    // PageUp: only a scroll event reaches the page, no wheel, touch or press
    top = 100;
    await act(async () => box.dispatchEvent(new Event('scroll', { bubbles: true })));
    m.finalAnswers.push(ok(reply()));
    m.player.playing = true;
    await act(async () => m.hf.onFinal?.(1, new Blob(['y']), 900, 'audio/webm'));
    await settle();
    expect(to).not.toHaveBeenCalled();
  });

  it('End turns the hands-free microphone off with the tap', async () => {
    await mount();
    await played();
    expect(m.hf.stop).not.toHaveBeenCalled();
    await act(async () => q('scene-end')?.click());
    expect(m.hf.stop).toHaveBeenCalled();
    expect(m.uploads[0].stopped).toBe(true);
    expect(m.replace).toHaveBeenCalled();
  });

  it('tap microphone: role speaking, recording, thinking', async () => {
    window.localStorage.removeItem('kazi.scenes.handsFree');
    await mount();
    expect(status()).toBe('roleSpeaking');
    m.player.playing = false;
    await act(async () => m.player.onDone?.());
    await settle();
    expect(status()).toBeNull(); // the button itself says "tap to talk"
    await act(async () => q('scene-mic')?.click());
    await settle();
    expect(phase()).toBe('recording');
    expect(status()).toBe('recording');
    m.finalAnswers.push(new Promise(() => undefined));
    await act(async () => m.tapFinal?.(1, new Blob(['z']), 1500));
    expect(phase()).toBe('waiting');
    expect(status()).toBe('thinking');
  });

  it('the orb is still when nobody is speaking into it', () => {
    expect(orbLevel('thinking', 0.2)).toBe(0);
    expect(orbLevel('roleSpeaking', 0.2)).toBe(0);
    expect(orbLevel('hearing', 0.5)).toBe(1);
    expect(orbLevel('recording', Number.NaN)).toBe(0);
  });
});
