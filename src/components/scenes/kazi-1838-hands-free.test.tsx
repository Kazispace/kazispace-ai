/**
 * @vitest-environment jsdom
 *
 * KAZI-1838 — hands-free talk on the scene screen (kazispace-ui scenario-english.md, Hands-free talk): the
 * microphone opens by itself after the role's lines, each stretch of speech is sent as an `auto` piece, and the
 * server's answer to a piece ends the turn. A pause never does; Done still does.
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
  },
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
  useLiveMic: () => ({ state: 'idle', level: 0, secondsLeft: null, open: m.tap.open, done: m.tap.done, cancel: m.tap.cancel }),
}));
vi.mock('@/hooks/use-hands-free-mic', () => ({
  useHandsFreeMic: ({ onPiece, onFinal }: { onPiece: typeof m.hf.onPiece; onFinal: typeof m.hf.onFinal }) => {
    m.hf.onPiece = onPiece;
    m.hf.onFinal = onFinal;
    return { state: m.hf.state, level: 0, heard: false, secondsLeft: null, open: m.hf.open, done: m.hf.done, stop: m.hf.stop, cancel: () => false, hasSpeech: m.hf.hasSpeech };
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
    constructor() {
      this.rec = { autos: [], finishes: 0, stopped: false };
      m.uploads.push(this.rec);
    }
    addPiece() {}
    addAutoPiece(seq: number) {
      this.rec.autos.push(seq);
      return Promise.resolve(m.autoAnswers.shift());
    }
    stop() {
      this.rec.stopped = true;
    }
    finish() {
      this.rec.finishes += 1;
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
  m.progress.mockResolvedValue({ success: true, status: 200, data: { checked_through_turn: 1, goals: { propose: false }, task_done: false, retry_after_ms: null } });
  m.player.playing = true;
  m.autoAnswers.length = 0;
  m.finalAnswers.length = 0;
  m.uploads.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.localStorage.removeItem(VOICE_SETTINGS_KEY);
});

describe('KAZI-1838 hands-free talk', () => {
  it('opens the microphone by itself once the role has finished, not before', async () => {
    await mount();
    await wait(HANDS_FREE_OPEN_DELAY_MS + 50);
    expect(m.hf.open).not.toHaveBeenCalled();
    await played();
    expect(m.hf.open).toHaveBeenCalledTimes(1);
    expect(m.tap.open).not.toHaveBeenCalled();
    expect(phase()).toBe('recording');
    expect(q('scene-status')?.getAttribute('data-status')).toBe('listening');
  });

  it('keeps listening on 202 and takes the answer to an auto piece as the end of the turn', async () => {
    await mount();
    await played();
    m.autoAnswers.push(ok({ received: 1 }, 202), ok(reply()));
    await piece(1);
    await settle();
    expect(phase()).toBe('recording');
    expect(m.hf.stop).not.toHaveBeenCalled();
    m.player.playing = true;
    await piece(2);
    await settle();
    expect(m.uploads[0].autos).toEqual([1, 2]);
    expect(m.hf.stop).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Wednesday works.');
    expect(phase()).toBe('talk');
  });

  it('Done ends the turn, and an auto answer that comes after it is not played twice', async () => {
    await mount();
    await played();
    let late: (v: unknown) => void = () => undefined;
    m.autoAnswers.push(new Promise((r) => { late = r; }));
    m.finalAnswers.push(ok(reply()));
    await piece(1);
    m.player.playing = true;
    await act(async () => m.hf.onFinal?.(2, new Blob(['x']), 1000, 'audio/webm'));
    await settle();
    expect(m.uploads[0].finishes).toBe(1);
    await act(async () => late(ok(reply())));
    await settle();
    expect(container.querySelectorAll('[data-testid="scene-screen"]').length).toBe(1);
    expect((container.textContent ?? '').split('Wednesday works.').length - 1).toBe(1);
  });

  it('a network failure or 503 on a piece keeps listening', async () => {
    await mount();
    await played();
    m.autoAnswers.push({ success: false, status: 0, errorCode: 'NETWORK_ERROR' }, { success: false, status: 503 });
    await piece(1);
    await piece(2);
    await settle();
    expect(phase()).toBe('recording');
    expect(m.hf.stop).not.toHaveBeenCalled();
  });

  it('does not open by itself before the explain-first card was answered', async () => {
    m.consented.mockReturnValue(false);
    await mount();
    await played();
    expect(m.hf.open).not.toHaveBeenCalled();
  });

  it('is off until the user turns the switch on: the tap microphone, and the switch beside it', async () => {
    window.localStorage.clear();
    await mount();
    await played();
    expect(m.hf.open).not.toHaveBeenCalled();
    const sw = q('scene-hands-free-toggle');
    expect(sw?.getAttribute('role')).toBe('switch');
    expect(sw?.getAttribute('aria-checked')).toBe('false');
    await act(async () => sw?.click());
    await wait(HANDS_FREE_OPEN_DELAY_MS + 50);
    expect(window.localStorage.getItem('kazi.scenes.handsFree')).toBe('1');
    expect(q('scene-hands-free-toggle')?.getAttribute('aria-checked')).toBe('true');
    expect(m.hf.open).toHaveBeenCalledTimes(1);
  });

  it('no switch and the tap microphone when the server does not offer it', async () => {
    await mount(null);
    await played();
    expect(m.hf.open).not.toHaveBeenCalled();
    expect(q('scene-hands-free-toggle')).toBeNull();
  });

  it('turned off while it listens with nothing said: the microphone closes and nothing is sent', async () => {
    await mount();
    await played();
    expect(phase()).toBe('recording');
    await act(async () => q('scene-hands-free-toggle')?.click());
    await wait(HANDS_FREE_OPEN_DELAY_MS + 50);
    expect(m.hf.stop).toHaveBeenCalledTimes(1);
    expect(m.hf.done).not.toHaveBeenCalled();
    expect(phase()).toBe('talk');
    expect(window.localStorage.getItem('kazi.scenes.handsFree')).toBe('0');
    expect(m.hf.open).toHaveBeenCalledTimes(1); // not opened again
  });

  it('turned off after something was said: that is sent as the turn', async () => {
    m.hf.hasSpeech.mockReturnValue(true);
    await mount();
    await played();
    await act(async () => q('scene-hands-free-toggle')?.click());
    expect(m.hf.done).toHaveBeenCalledTimes(1);
    expect(m.hf.stop).not.toHaveBeenCalled();
  });

  it('is its own switch: on with Hold to record chosen, it is still hands-free and the button works by tap', async () => {
    setVoiceSettings({ holdToRecord: true });
    await mount();
    await played();
    expect(m.hf.open).toHaveBeenCalledTimes(1);
    expect(q('scene-hands-free-toggle')).not.toBeNull();
    expect(container.querySelector('[data-mode]')?.getAttribute('data-mode')).toBe('tap');
  });

  it('falls back to the tap microphone where speech cannot be heard', async () => {
    m.hf.open.mockResolvedValue('no_device');
    await mount();
    await played();
    expect(m.tap.open).toHaveBeenCalledTimes(1);
    expect(phase()).toBe('recording');
    expect(q('scene-hands-free-toggle')).toBeNull();
  });
});
