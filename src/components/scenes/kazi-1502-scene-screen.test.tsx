/**
 * @vitest-environment jsdom
 *
 * KAZI-1502 F-1, slice 2 — the scene screen and the review (kazispace-ui scenario-english.md 0.1, The scene
 * screen: Layout · Answers · Progress · The goals sheet · Closing · Ending; Care; Review; Events).
 *
 * The microphone, the sentence player and the uploader are stand-ins the test drives: the microphone delivers a
 * last piece on demand, the player finishes a part on demand, the uploader answers with what the test queued.
 */
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  sendEnd: vi.fn(),
  postEnd: vi.fn(),
  progress: vi.fn(),
  closing: vi.fn(),
  turn: vi.fn(),
  review: vi.fn(),
  events: vi.fn(),
  consented: vi.fn(),
  mic: { onFinal: null as null | ((seq: number, audio: Blob, ms: number, mime: string) => void), open: vi.fn(), done: vi.fn(), cancel: vi.fn(), state: 'idle' },
  player: { onDone: null as null | (() => void), lines: [] as { text: string }[], pause: vi.fn(), playing: true },
  answers: [] as unknown[],
  uploads: [] as { opts: Record<string, unknown>; finishes: number; stopped: boolean }[],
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
  sendScenarioEnd: m.sendEnd,
  postScenarioEnd: m.postEnd,
  getScenarioProgress: m.progress,
  getScenarioClosing: m.closing,
  getScenarioTurn: m.turn,
  getScenarioReview: m.review,
  postScenarioEvents: m.events,
}));
vi.mock('@/hooks/use-live-mic', () => ({
  useLiveMic: ({ onFinal }: { onFinal: typeof m.mic.onFinal }) => {
    m.mic.onFinal = onFinal;
    return { state: m.mic.state, level: 0, secondsLeft: null, open: m.mic.open, done: m.mic.done, cancel: m.mic.cancel };
  },
}));
vi.mock('@/hooks/use-sentence-player', () => ({
  useSentencePlayer: ({ sentences, onDone }: { sentences: { text: string }[]; onDone: () => void }) => {
    m.player.onDone = onDone;
    m.player.lines = sentences;
    // Every line of the part counts as reached; `playing` is the test's to set.
    return { index: Math.max(0, sentences.length - 1), done: !m.player.playing, playing: m.player.playing, pause: m.player.pause, play: vi.fn(), repeat: vi.fn() };
  },
}));
vi.mock('@/lib/radio/live-uploader', () => ({
  LiveTurnUpload: class {
    rec: { opts: Record<string, unknown>; finishes: number; stopped: boolean };
    constructor(opts: Record<string, unknown>) {
      this.rec = { opts, finishes: 0, stopped: false };
      m.uploads.push(this.rec);
    }
    addPiece() {}
    stop() {
      this.rec.stopped = true;
    }
    finish() {
      this.rec.finishes += 1;
      return Promise.resolve(m.answers.shift());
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

import { SceneReview } from '@/components/scenes/scene-review';
import { SceneScreen } from '@/components/scenes/scene-screen';
import { useUIStore } from '@/lib/store';
import { setVoiceSettings, VOICE_SETTINGS_KEY } from '@/lib/voice/settings';
import { sceneReviewHref, scenesHref } from '@/lib/scenario/routes';
import { finishedSceneFor, peekStartedScene, setFinishedScene, setStartedScene, takeStartedScene } from '@/lib/scenario/session';
import type { ScenarioCard, ScenarioReview, ScenarioSession, ScenarioTurn } from '@/types/scenario';
import { lightLookClasses } from '@/components/scenes/scenes-look.test-utils';

const CARD: ScenarioCard = {
  key: 'team_meeting_b1',
  title_zh: '工作会议',
  title_en: 'A work meeting',
  level: 'b1',
  can_do: 'Can agree what to do.',
  role_name: 'your colleague',
  learner_role: 'You are on the same project.',
  goals: [
    { key: 'propose', text: '提出一个时间' },
    { key: 'split', text: '确认分工' },
  ],
  target_expressions: [
    { text: 'How about ...', goal: 'propose' },
    { text: "I'll take care of ...", goal: 'split' },
  ],
  turns_max: 10,
};
const SESSION: ScenarioSession = {
  session_id: 'ss1',
  status: 'talking',
  card: CARD,
  opening: [{ seq: 1, clip_id: 'o1', text: 'Hi, thanks for joining.', audio_url: 'https://a/o1.mp3' }],
  limits: { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20 },
};
const LAST = { result: 'not_done' as const, goals_met: 1, goals_total: 2, at: '2026-11-29T10:00:00Z' };
const ok = <T,>(data: T) => ({ success: true, status: 200, data });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode, error: errorCode ?? 'x' });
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
const PROGRESS = { checked_through_turn: 1, goals: { propose: false, split: false }, task_done: false, retry_after_ms: null };

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = async (el: Element | null) => {
  expect(el).not.toBeNull();
  await act(async () => (el as HTMLElement).click());
  await settle();
};
const phase = () => q('scene-screen')?.getAttribute('data-phase');

async function mount() {
  setStartedScene({ session: SESSION, lastResult: LAST });
  await act(async () => root.render(<SceneScreen locale="zh" />));
  await settle();
}
/** The user taps the microphone, talks, and taps Done; the server answers with `answer`. */
async function say(answer: unknown) {
  m.answers.push(answer);
  await click(q('scene-mic'));
  await act(async () => m.mic.onFinal?.(1, new Blob(['x']), 1000, 'audio/webm'));
  await settle();
}
/** The role's current part finishes playing. */
async function played() {
  m.player.playing = false;
  await act(async () => m.player.onDone?.());
  await settle();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  for (const f of [m.replace, m.push, m.sendEnd, m.postEnd, m.progress, m.closing, m.turn, m.review, m.events, m.consented, m.mic.open, m.mic.done, m.mic.cancel, m.player.pause]) f.mockReset();
  m.mic.open.mockResolvedValue('ok');
  m.consented.mockReturnValue(true);
  m.progress.mockResolvedValue(ok(PROGRESS));
  m.events.mockResolvedValue(ok({ accepted: 1, duplicates: 0 }));
  m.player.playing = true;
  m.answers = [];
  m.uploads = [];
  takeStartedScene();
  // Nothing handed over from an earlier test.
  setFinishedScene({ sessionId: 'another', cardKey: 'x', lastResult: null });
});
afterEach(async () => {
  act(() => root.unmount());
  // The unmount ending waits one task (KAZI-1537): let it run here, not inside the next test.
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  container.remove();
});

describe('Screens and back', () => {
  it('opened with no scene in hand: back to the scene list, nothing drawn, nothing sent', async () => {
    await act(async () => root.render(<SceneScreen locale="zh" />));
    await settle();
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(q('scene-screen')).toBeNull();
    expect(m.sendEnd).not.toHaveBeenCalled();
  });
});

describe('Layout', () => {
  it('End in place of back, the role as sent, the AI label always, the turn counter, no text box', async () => {
    await mount();
    expect(q('scene-end')?.textContent).toBe('scenes.end');
    expect(q('scene-role-name')?.textContent).toBe('your colleague');
    expect(q('scene-ai-label')?.textContent).toBe('scenes.aiLabel');
    expect(q('scene-turn')?.textContent).toBe('scenes.turn:{"n":1,"total":10}');
    expect(container.querySelector('input, textarea')).toBeNull();
    expect(qa('scene-line').map((l) => l.textContent)).toEqual(['Hi, thanks for joining.']);
  });
});

describe('Answers', () => {
  it('reply: the user turn is a marker, never a transcript; the role line follows; the counter goes up', async () => {
    await mount();
    await say(ok(reply()));
    expect(qa('scene-you')).toHaveLength(1);
    expect(q('scene-you')?.textContent).toBe('scenes.youSpoke');
    expect(qa('scene-line').map((l) => l.textContent)).toEqual(['Hi, thanks for joining.', 'Wednesday works.']);
    expect(q('scene-turn')?.textContent).toBe('scenes.turn:{"n":2,"total":10}');
    expect(phase()).toBe('talk');
    // Scenario English's own endpoint and "pieces missing" code go to the shared uploader.
    expect(m.uploads[0].opts.sessionId).toBe('ss1');
    expect(m.uploads[0].opts.missingCode).toBe('scenario_chunks_missing');
    expect(String(m.uploads[0].opts.turnId)).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
  });

  it('a turn spoken in Chinese: one way to say it in English under that turn', async () => {
    await mount();
    await say(ok(reply({ used_chinese: true, suggest: 'How about Wednesday?' })));
    expect(q('scene-suggest')?.textContent).toBe('scenes.suggest：How about Wednesday?'); // full-width after Chinese (KAZI-1537)
    // Not on an English turn, even if the server sent one.
    await played();
    await say(ok(reply({ turn_id: 't2', turn_no: 2, used_chinese: false, suggest: 'x' })));
    expect(qa('scene-suggest')).toHaveLength(1);
  });

  it('retry: the notice above the microphone, the counter stays, a new turn id next time', async () => {
    await mount();
    await say(ok(reply({ kind: 'retry', segments: [], turn_no: null, notice: { kind: 'retry', code: 'voice_unrecognized', text: '没太听清，可以再说一次吗？' } })));
    expect(q('scene-retry-line')?.textContent).toBe('没太听清，可以再说一次吗？');
    expect(q('scene-turn')?.textContent).toBe('scenes.turn:{"n":1,"total":10}');
    expect(qa('scene-you')).toHaveLength(0);
    await say(ok(reply()));
    expect(m.uploads[0].opts.turnId).not.toBe(m.uploads[1].opts.turnId);
  });

  it('ended: the notice as sent and a button to the review; nothing more is sent on leaving', async () => {
    await mount();
    await say(ok(reply({ kind: 'ended', segments: [], final: true, notice: { kind: 'ended', code: 'retry_limit', text: '这一段我们没接上，这一场先到这里。' } })));
    expect(phase()).toBe('ended');
    expect(q('scene-notice')?.textContent).toBe('这一段我们没接上，这一场先到这里。');
    await click(q('scene-review-open'));
    expect(m.replace).toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
    act(() => root.unmount());
    expect(m.sendEnd).not.toHaveBeenCalled();
    root = createRoot(container);
  });

  it("ended because the day's scenes ran out: Done, back to the list, no review", async () => {
    await mount();
    await say(ok(reply({ kind: 'ended', segments: [], notice: { kind: 'quota', code: 'scenario_limit', text: '今天的场景次数用完了。' } })));
    expect(q('scene-review-open')).toBeNull();
    await click(q('scene-done'));
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
  });

  it('503 on the last piece: the scene has not ended; Retry sends the same piece again', async () => {
    await mount();
    await say(fail(503, 'scenario_unavailable'));
    expect(q('scene-unavailable')).not.toBeNull();
    // Said in the page, not over it (#330 review R1): End stays in reach and nothing traps the keyboard.
    expect(q('scene-unavailable')?.closest('footer')).not.toBeNull();
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(q('scene-end')).not.toBeNull();
    m.answers.push(ok(reply()));
    await click(q('scene-unavailable-retry'));
    expect(m.uploads).toHaveLength(1);
    expect(m.uploads[0].finishes).toBe(2);
    expect(qa('scene-line').map((l) => l.textContent)).toContain('Wednesday works.');
  });

  it('409 scenario_session_ended: said, then the review', async () => {
    await mount();
    await say(fail(409, 'scenario_session_ended'));
    expect(q('scene-notice')?.textContent).toBe('scenes.sessionEnded');
    expect(q('scene-review-open')).not.toBeNull();
  });

  it.each([
    ['409 scenario_session_not_found', fail(409, 'scenario_session_not_found')],
    ['403 scenario_refused', fail(403, 'scenario_refused')],
    ['404', fail(404)],
  ])('%s: back to the scene list', async (_name, answer) => {
    await mount();
    await say(answer);
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
  });

  it('a line with no audio yet is asked for once', async () => {
    m.turn.mockResolvedValue(ok(reply({ segments: [{ seq: 1, text: 'Wednesday works.', audio_url: 'https://a/r1.mp3', pending: false }, { seq: 2, text: 'Who does the slides?', audio_url: 'https://a/r2.mp3', pending: false }] })));
    await mount();
    await say(ok(reply({ segments: [{ seq: 1, text: 'Wednesday works.', audio_url: 'https://a/r1.mp3', pending: false }, { seq: 2, text: 'Who does the slides?', audio_url: null, pending: true }] })));
    expect(m.turn).toHaveBeenCalledTimes(1);
    expect(m.turn).toHaveBeenCalledWith('ss1', 't1');
  });
});

describe('Recording', () => {
  it('the first tap on a device explains first; Allow then records', async () => {
    m.consented.mockReturnValue(false);
    await mount();
    await click(q('scene-mic'));
    expect(q('scene-consent')).not.toBeNull();
    expect(m.mic.open).not.toHaveBeenCalled();
    // The role is not stopped by the card: only by a recording that starts.
    expect(m.player.pause).not.toHaveBeenCalled();
    await click(q('scene-consent-allow'));
    expect(m.player.pause).toHaveBeenCalled();
    expect(m.mic.open).toHaveBeenCalledTimes(1);
    expect(phase()).toBe('recording');
  });

  it('"Not now" on the microphone card leaves the role speaking (#330 review R1)', async () => {
    m.consented.mockReturnValue(false);
    await mount();
    await click(q('scene-mic'));
    await click(q('scene-consent-later'));
    expect(q('scene-consent')).toBeNull();
    expect(m.player.pause).not.toHaveBeenCalled();
    expect(m.mic.open).not.toHaveBeenCalled();
  });

  it('503, then End: the scene is ended from the same screen', async () => {
    await mount();
    await say(fail(503, 'scenario_unavailable'));
    await click(q('scene-end'));
    expect(m.sendEnd).toHaveBeenCalledTimes(1);
  });

  // KAZI-1583 (scenario-english.md 0.10, Age rules): a recording refused in the middle of a scene.
  it.each([
    ['scenario_rest_time', '现在是休息时间，明早再来练。'],
    ['scenario_daily_time_used', '今天的练习时间用完了，明天再来。'],
  ])('403 %s on a recording: the server\'s message, no more recording, End still in reach', async (code, text) => {
    await mount();
    await say({ success: false, status: 403, errorCode: code, error: text });
    expect(q('scene-age-gate')?.textContent).toBe(text);
    // Nothing to retry (the pause lifts on the server's side), no microphone, and the scene has not ended.
    expect(q('scene-unavailable-retry')).toBeNull();
    expect(q('scene-mic')).toBeNull();
    expect(m.replace).not.toHaveBeenCalled();
    await click(q('scene-end'));
    expect(m.sendEnd).toHaveBeenCalledTimes(1);
  });

  it('tapping while the role speaks stops the role', async () => {
    await mount();
    await click(q('scene-mic'));
    expect(m.player.pause).toHaveBeenCalled();
  });

  it('a blocked microphone opens the help; the scene is not ended', async () => {
    m.mic.open.mockResolvedValue('blocked');
    await mount();
    await click(q('scene-mic'));
    expect(q('scene-mic')?.getAttribute('data-state')).toBe('unavailable');
    expect(m.sendEnd).not.toHaveBeenCalled();
  });
});

describe('Progress', () => {
  it('asked after a reply; done goals are ticked in the goals sheet and never go back', async () => {
    m.progress.mockResolvedValueOnce(ok({ ...PROGRESS, goals: { propose: true, split: false } }));
    await mount();
    await say(ok(reply()));
    expect(m.progress).toHaveBeenCalledWith('ss1');
    await click(q('scene-goals-open'));
    expect(qa('scene-goals-goal').map((g) => g.getAttribute('data-done'))).toEqual(['true', 'false']);
    await click(q('scene-goals-close'));
    await played();
    m.progress.mockResolvedValueOnce(ok({ ...PROGRESS, goals: { propose: false, split: false } }));
    await say(ok(reply({ turn_id: 't2', turn_no: 2 })));
    await click(q('scene-goals-open'));
    expect(qa('scene-goals-goal').map((g) => g.getAttribute('data-done'))).toEqual(['true', 'false']);
  });

  it('task done: the card waits for the role to finish, shows once, and Keep going sends no end', async () => {
    m.progress.mockResolvedValue(ok({ ...PROGRESS, goals: { propose: true, split: true }, task_done: true }));
    await mount();
    await say(ok(reply()));
    expect(q('scene-task-done')).toBeNull(); // the role is still speaking
    await played();
    expect(q('scene-task-done')?.getAttribute('role')).toBe('dialog');
    expect(q('scene-mic')?.getAttribute('data-state')).toBe('off');
    await click(q('scene-task-done-continue'));
    expect(q('scene-task-done')).toBeNull();
    expect(m.postEnd).not.toHaveBeenCalled();
    expect(m.events.mock.calls.at(-1)).toEqual(['ss1', [expect.objectContaining({ kind: 'scenario_done_choice', choice: 'continue' })]]);
    // Not shown again, even if task_done stays true.
    m.player.playing = true;
    await say(ok(reply({ turn_id: 't2', turn_no: 2 })));
    await played();
    expect(q('scene-task-done')).toBeNull();
  });

  it('End now: done_end, the closing line from that answer, then the review', async () => {
    m.progress.mockResolvedValue(ok({ ...PROGRESS, task_done: true }));
    m.postEnd.mockResolvedValue(ok({ session_id: 'ss1', status: 'ready', end_reason: 'done_end', closing: [{ seq: 1, clip_id: 'c', text: 'Perfect, that is settled then.', audio_url: 'https://a/c.mp3' }] }));
    await mount();
    await say(ok(reply()));
    await played();
    m.player.playing = true;
    await click(q('scene-task-done-end'));
    expect(m.postEnd).toHaveBeenCalledWith('ss1', 'done_end');
    expect(m.events.mock.calls.some((c) => c[1][0].kind === 'scenario_done_choice' && c[1][0].choice === 'end')).toBe(true);
    expect(qa('scene-line').map((l) => l.textContent)).toContain('Perfect, that is settled then.');
    await played();
    expect(m.replace).toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
    expect(m.sendEnd).not.toHaveBeenCalled(); // the server has ended it: user_end is not sent on top
    expect(finishedSceneFor('ss1')).toEqual({ sessionId: 'ss1', cardKey: 'team_meeting_b1', lastResult: LAST });
  });

  it('409 scenario_not_done: the card closes and the talk goes on', async () => {
    m.progress.mockResolvedValue(ok({ ...PROGRESS, task_done: true }));
    m.postEnd.mockResolvedValue(fail(409, 'scenario_not_done'));
    await mount();
    await say(ok(reply()));
    await played();
    await click(q('scene-task-done-end'));
    expect(q('scene-task-done')).toBeNull();
    expect(phase()).toBe('talk');
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('is not asked after the last turn', async () => {
    m.closing.mockResolvedValue(ok({ session_id: 'ss1', status: 'ready', end_reason: 'turn_limit', closing: [] }));
    await mount();
    await say(ok(reply({ kind: 'final', final: true })));
    expect(m.progress).not.toHaveBeenCalled();
  });
});

describe('Cards that cover the screen', () => {
  it('keep focus inside; Escape closes the goals sheet and is "Keep going" on the task done card', async () => {
    m.progress.mockResolvedValue(ok({ ...PROGRESS, task_done: true }));
    await mount();
    await click(q('scene-goals-open'));
    expect(q('scene-goals')?.contains(document.activeElement)).toBe(true);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await settle();
    expect(q('scene-goals')).toBeNull();
    await say(ok(reply()));
    await played();
    expect(q('scene-task-done')?.contains(document.activeElement)).toBe(true);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await settle();
    expect(q('scene-task-done')).toBeNull();
    expect(m.postEnd).not.toHaveBeenCalled();
    expect(m.events.mock.calls.at(-1)?.[1][0]).toMatchObject({ kind: 'scenario_done_choice', choice: 'continue' });
  });
});

describe('Layout (KAZI-1541, Scenario English 0.5)', () => {
  it('the turn bar follows the turns taken; the goal strip shows a mark per goal and the count', async () => {
    m.progress.mockResolvedValue(ok({ ...PROGRESS, goals: { propose: true, split: false } }));
    await mount();
    expect((q('scene-turn-bar')?.firstElementChild as HTMLElement).style.width).toBe('0%');
    expect(q('scene-turn-bar')?.getAttribute('aria-hidden')).toBe('true'); // decorative: the counter text says it
    expect(qa('scene-goal-mark').map((g) => g.getAttribute('data-done'))).toEqual(['false', 'false']);
    await say(ok(reply()));
    expect((q('scene-turn-bar')?.firstElementChild as HTMLElement).style.width).toBe('10%');
    expect(qa('scene-goal-mark').map((g) => g.getAttribute('data-done'))).toEqual(['true', 'false']);
    expect(q('scene-goals-count')?.textContent).toBe('scenes.goalsMet:{"met":1,"total":2}');
    expect(q('scene-goals-open')?.getAttribute('aria-label')).toBe('scenes.goals.open, scenes.goalsMet:{"met":1,"total":2}');
    // A card-shaped tap target (kazispace-ui #123 R1): filled, a trailing chevron, a hover ring — no outline.
    expect(q('scene-goals-open')?.querySelector('svg.lucide-chevron-right')).not.toBeNull();
    expect(q('scene-goals-open')?.className).toContain('hover:ring-1');
  });

  it('role lines in bubbles: the icon leads each answer, the line playing is raised and ringed', async () => {
    await mount();
    const bubbles = qa('scene-bubble');
    expect(bubbles).toHaveLength(1);
    expect(bubbles[0].className).toContain('ring-radio-ring'); // the opening is playing
    expect((qa('scene-role-icon')[0] as HTMLElement).style.visibility).toBe('visible');
    await played();
    expect(qa('scene-bubble')[0].className).not.toContain('ring-radio-ring');
    expect(qa('scene-bubble')[0].className).toContain('bg-radio-surface');
  });

  it("the user's marker has a microphone icon and never their words; the suggestion is a hint card", async () => {
    await mount();
    await say(ok(reply({ used_chinese: true, suggest: 'How about Wednesday?' })));
    expect(q('scene-you')?.querySelector('svg')).not.toBeNull();
    const hint = q('scene-suggest') as HTMLElement;
    expect(hint.className).toContain('bg-radio-surface');
    expect(hint.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('the task done card carries a decorative check', async () => {
    m.progress.mockResolvedValue(ok({ ...PROGRESS, goals: { propose: true, split: true }, task_done: true }));
    await mount();
    await say(ok(reply()));
    await played();
    expect(q('scene-task-done-check')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('The goals sheet', () => {
  it('opening it and tapping an expression are reported; it never shows what the user said', async () => {
    await mount();
    await click(q('scene-goals-open'));
    expect(m.events.mock.calls.at(-1)?.[1][0].kind).toBe('scenario_hint_tap');
    expect(q('scene-goals')?.textContent).toContain('提出一个时间');
    // KAZI-1537: an unfinished goal's circle is drawn (not the sheet's own colour); the expression is a toggle,
    // not a disclosure with nothing to disclose.
    const marks = qa('scene-goals-goal').map((g) => g.querySelector('span')?.className ?? '');
    expect(marks.every((c) => !/border-radio-surface-raised(\s|$)/.test(c))).toBe(true);
    const expr = qa('scene-goals-expression')[0];
    expect(expr.hasAttribute('aria-expanded')).toBe(false);
    expect(expr.className).toContain('border-radio-muted'); // a toggle: outlined (Scenario English 0.5)
    expect(expr.getAttribute('aria-pressed')).toBe('false');
    await click(expr);
    expect(qa('scene-goals-expression')[0].getAttribute('aria-pressed')).toBe('true');
    // An outlined button's edge is visible: not surface-raised on surface (1.09:1), but text-muted (kazispace-ui #120 R1).
    for (const b of Array.from(document.querySelectorAll('button'))) {
      expect(b.className).not.toMatch(/border-radio-surface-raised/);
    }
    expect(q('scene-goals-close')?.className).toContain('border-radio-muted');
    expect(m.events.mock.calls.at(-1)?.[1][0].kind).toBe('scenario_expression_tap');
    for (const call of m.events.mock.calls) {
      // An event carries an id and a kind (and the choice): no text, no time.
      expect(Object.keys(call[1][0]).sort()).toEqual(['client_event_id', 'kind']);
    }
  });
});

describe('Closing', () => {
  it('a final answer: its lines play, then the closing line is fetched (pending, then ready), then the review', async () => {
    m.closing
      .mockResolvedValueOnce(ok({ session_id: 'ss1', status: 'pending', end_reason: 'turn_limit', closing: [], retry_after_ms: 60 }))
      .mockResolvedValueOnce(ok({ session_id: 'ss1', status: 'ready', end_reason: 'turn_limit', closing: [{ seq: 1, clip_id: 'c', text: 'Sorry, I have to run.', audio_url: null }] }));
    await mount();
    await say(ok(reply({ kind: 'final', final: true })));
    expect(phase()).toBe('closing');
    expect(q('scene-mic')).toBeNull();
    expect(m.closing).not.toHaveBeenCalled(); // not until the role's last answer has played
    await played();
    expect(q('scene-closing-wait')?.textContent).toBe('scenes.closing.wait');
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    await settle();
    expect(m.closing).toHaveBeenCalledTimes(2);
    expect(qa('scene-line').map((l) => l.textContent)).toContain('Sorry, I have to run.');
    await played();
    expect(m.replace).toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
  });

  it('left the scene twice (a final answer with no line): straight to the closing line', async () => {
    m.closing.mockResolvedValue(ok({ session_id: 'ss1', status: 'ready', end_reason: 'off_topic', closing: [] }));
    await mount();
    await say(ok(reply({ kind: 'final', final: true, segments: [] })));
    expect(m.closing).toHaveBeenCalledWith('ss1');
    expect(m.replace).toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
  });

  it('409 scenario_no_closing: the review', async () => {
    m.closing.mockResolvedValue(fail(409, 'scenario_no_closing'));
    await mount();
    await say(ok(reply({ kind: 'final', final: true })));
    await played();
    expect(m.replace).toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
  });
});

describe('Ending', () => {
  it('End stops the voice, sends user_end once and opens the review', async () => {
    await mount();
    await click(q('scene-end'));
    expect(m.player.pause).toHaveBeenCalled();
    expect(m.sendEnd.mock.calls).toEqual([['ss1', 'user_end']]);
    expect(m.replace).toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
    act(() => root.unmount());
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(m.sendEnd).toHaveBeenCalledTimes(1);
    root = createRoot(container);
  });

  it("StrictMode's first mount (unmount, remount) does not end the scene; a real unmount still does (KAZI-1537)", async () => {
    setStartedScene({ session: SESSION, lastResult: LAST });
    await act(async () => root.render(<StrictMode><SceneScreen locale="zh" /></StrictMode>));
    await settle();
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(m.sendEnd).not.toHaveBeenCalled();
    expect(q('scene-screen')).not.toBeNull();
    // Handed over after mount: a later scene screen (or a reload) does not get it again.
    expect(peekStartedScene()).toBeNull();
    act(() => root.unmount());
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(m.sendEnd.mock.calls).toEqual([['ss1', 'user_end']]);
    root = createRoot(container);
  });

  it('the header lines up with the talk column (KAZI-1537)', async () => {
    await mount();
    // KAZI-1588 (kazispace-ui D60): both the header and the talk column use the one page width. ❌ Former: max-w-2xl.
    expect(q('scene-header-row')?.className).toContain('max-w-content');
    expect(q('scene-talk')?.className).toContain('max-w-content');
    expect(q('scene-header-row')?.contains(q('scene-end'))).toBe(true);
    expect(q('scene-header-row')?.contains(q('scene-turn'))).toBe(true);
  });

  it('leaving the page any other way ends the scene too', async () => {
    await mount();
    act(() => root.unmount());
    // The unmount ending waits one task, so a StrictMode remount can cancel it (KAZI-1537).
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(m.sendEnd.mock.calls).toEqual([['ss1', 'user_end']]);
    root = createRoot(container);
  });
});

describe('Care', () => {
  it('crisis: the talk is cleared, the care text shown, one button to the list; no closing, no review', async () => {
    await mount();
    await say(ok(reply({ kind: 'crisis', segments: [], notice: { kind: 'paused', code: 'crisis', text: '如果你此刻有伤害自己的念头，请联系身边信任的人。' } })));
    expect(q('scene-care')?.getAttribute('role')).toBe('alertdialog');
    expect(q('scene-care')?.textContent).toContain('请联系身边信任的人');
    expect(qa('scene-line')).toHaveLength(0);
    expect(m.closing).not.toHaveBeenCalled();
    await click(q('scene-care-done'));
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(m.replace).not.toHaveBeenCalledWith(sceneReviewHref('zh', 'ss1'));
  });
});

describe('Review', () => {
  const READY: ScenarioReview = {
    status: 'ready',
    end_reason: 'turn_limit',
    result: 'not_done',
    goals: [
      { key: 'propose', text: '提出一个时间', level: 'met', evidence: 'How about Monday?' },
      { key: 'respond', text: '回应', level: 'partial', evidence: 'Um... Wednesday?' },
      { key: 'split', text: '确认分工', level: 'not_met', evidence: null },
      { key: 'other', text: '别的', level: 'unknown', evidence: null, reason: 'asr_unusable' },
    ],
    fixes: [{ said: 'I... slides... maybe.', better: "I'll take care of the slides.", why_zh: '说清谁做什么。' }],
    expressions: [{ text: 'How about ...', goal: 'propose', layer: 'loose' }],
    lines: [],
  };
  const mountReview = async () => {
    await act(async () => root.render(<SceneReview locale="zh" sessionId="ss1" />));
    await settle();
  };

  it('pending, then ready: the result label, each goal with its mark and evidence, fixes, expressions', async () => {
    setFinishedScene({ sessionId: 'ss1', cardKey: 'team_meeting_b1', lastResult: LAST });
    m.review.mockResolvedValueOnce(ok({ ...READY, status: 'pending', result: null, goals: null, fixes: [], expressions: [], retry_after_ms: 60 })).mockResolvedValue(ok(READY));
    await mountReview();
    expect(q('scene-review-wait')?.textContent).toContain('scenes.review.wait');
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    await settle();
    expect(q('scene-review-result')?.textContent).toBe('scenes.result.notDone');
    expect(q('scene-review-last-time')?.textContent).toBe('scenes.review.lastTime:{"met":1,"total":2}');
    const goals = qa('scene-review-goal');
    expect(goals.map((g) => g.getAttribute('data-level'))).toEqual(['met', 'partial', 'not_met', 'unknown']);
    expect(goals.map((g) => g.querySelector('[data-testid="scene-review-level"]')?.textContent)).toEqual([
      'scenes.goal.met', 'scenes.goal.partial', 'scenes.goal.notMet', 'scenes.goal.unknown',
    ]);
    // A mark and its label, never colour alone (Accessibility); one icon set, one size (KAZI-1537).
    expect(goals.map((g) => g.querySelector('[data-testid="scene-review-mark"]')?.getAttribute('data-mark'))).toEqual([
      'met', 'partial', 'not_met', 'unknown',
    ]);
    // KAZI-1538 (D52): the review in the dark look; no result drawn in red.
    expect(q('scene-review')?.className).toContain('from-radio-bg-top');
    expect(lightLookClasses(container)).toEqual([]);
    expect(goals.map((g) => g.querySelector('[data-testid="scene-review-evidence"]')?.textContent)).toEqual([
      'How about Monday?', 'Um... Wednesday?', 'scenes.review.neverSaid', 'scenes.review.unknown',
    ]);
    // The reason is a code for KaziSpace's use: never shown.
    expect(q('scene-review')?.textContent).not.toContain('asr_unusable');
    expect(q('scene-review-fix')?.textContent).toContain("I'll take care of the slides.");
    expect(q('scene-review-expressions')?.textContent).toContain('How about ...');
    expect(q('scene-review-again')?.getAttribute('href')).toBe('/zh/scenes/card/team_meeting_b1');
    expect(q('scene-review-other')?.getAttribute('href')).toBe(scenesHref('zh'));
    // No score, no level.
    expect(q('scene-review')?.textContent).not.toMatch(/\d+\s*\/\s*100|CEFR|IELTS/);
  });

  it('"Practise this scene again" is reported once, for the scene just reviewed', async () => {
    setFinishedScene({ sessionId: 'ss1', cardKey: 'team_meeting_b1', lastResult: null });
    m.review.mockResolvedValue(ok(READY));
    await mountReview();
    q('scene-review-again')?.addEventListener('click', (e) => e.preventDefault());
    await click(q('scene-review-again'));
    await click(q('scene-review-again'));
    expect(m.events.mock.calls).toEqual([['ss1', [expect.objectContaining({ kind: 'scenario_retry' })]]]);
    // No earlier result for this card: no comparison.
    expect(q('scene-review-last-time')).toBeNull();
  });

  it('a scene whose result is not shown: fixes and expressions only, and nothing about what is missing', async () => {
    m.review.mockResolvedValue(ok({ ...READY, result: null, goals: null }));
    await mountReview();
    expect(q('scene-review-result')).toBeNull();
    expect(q('scene-review-goals')).toBeNull();
    expect(q('scene-review-last-time')).toBeNull();
    expect(q('scene-review-fix')).not.toBeNull();
    // Opened without the scene in hand (the records, a reload): no "again", which needs the card.
    expect(q('scene-review-again')).toBeNull();
  });

  it('failed: the result and goals if sent, a plain line, the user own lines, no fixes', async () => {
    m.review.mockResolvedValue(ok({ ...READY, status: 'failed', result: 'cannot_judge', fixes: [], lines: ['How about Monday?', 'OK.'] }));
    await mountReview();
    expect(q('scene-review-result')?.textContent).toBe('scenes.result.cannotJudge');
    expect(q('scene-review-failed')?.textContent).toContain('scenes.review.failed');
    expect(q('scene-review-failed')?.textContent).toContain('How about Monday?');
    expect(q('scene-review-fixes')).toBeNull();
  });

  it('409 scenario_no_review: said, with Done', async () => {
    m.review.mockResolvedValue(fail(409, 'scenario_no_review'));
    await mountReview();
    expect(q('scene-review-none')?.textContent).toBe('scenes.review.none');
    expect(q('scene-review-done')?.getAttribute('href')).toBe(scenesHref('zh'));
  });

  it('cannot be read: an inline error whose retry asks again', async () => {
    m.review.mockResolvedValueOnce(fail(500)).mockResolvedValue(ok(READY));
    await mountReview();
    await click(q('scene-review-error')!.querySelector('button'));
    expect(q('scene-review-result')).not.toBeNull();
  });

  // KAZI-1545 (Scenario English 0.7, Review: Page heading): exactly one h1, `scenes.review.title`, in every state.
  it('0.7: one page heading in every state, and the result badge is not it', async () => {
    const heading = () => {
      const h1s = Array.from(container.querySelectorAll('h1'));
      expect(h1s).toHaveLength(1);
      expect(h1s[0].textContent).toBe('scenes.review.title');
      expect(h1s[0].className).toContain('sr-only');
    };
    const states: [string, () => void][] = [
      ['pending', () => m.review.mockResolvedValue(ok({ ...READY, status: 'pending', result: null, goals: null, fixes: [], expressions: [], retry_after_ms: 60_000 }))],
      ['ready', () => m.review.mockResolvedValue(ok(READY))],
      ['ready, no result', () => m.review.mockResolvedValue(ok({ ...READY, result: null }))],
      ['ready, nothing shown', () => m.review.mockResolvedValue(ok({ ...READY, result: null, goals: null }))],
      ['failed, no result', () => m.review.mockResolvedValue(ok({ ...READY, status: 'failed', result: null, goals: null, fixes: [], lines: ['OK.'] }))],
      ['none', () => m.review.mockResolvedValue(fail(409, 'scenario_no_review'))],
      ['error', () => m.review.mockResolvedValue(fail(500))],
    ];
    for (const [name, arrange] of states) {
      arrange();
      await act(async () => root.render(<SceneReview locale="zh" sessionId={`ss-${name}`} />));
      await settle();
      expect(q('scene-review')?.getAttribute('data-state'), name).toBe(name.split(',')[0] === 'failed' || name.startsWith('ready') ? 'review' : name);
      heading();
    }
    m.review.mockResolvedValue(ok(READY));
    await act(async () => root.render(<SceneReview locale="zh" sessionId="ss-badge" />));
    await settle();
    expect(q('scene-review-result')?.closest('h1,h2,h3')).toBeNull();
  });

  // KAZI-1542 (Scenario English 0.6, Review layout).
  it('0.6: a summary card with the ring, the result badge, the met count and last time', async () => {
    setFinishedScene({ sessionId: 'ss1', cardKey: 'team_meeting_b1', lastResult: LAST });
    m.review.mockResolvedValue(ok(READY));
    await mountReview();
    const summary = q('scene-review-summary')!;
    expect(summary.querySelector('[data-testid="scene-review-result-badge"]')?.getAttribute('data-result')).toBe('not_done');
    // The same count the records keep: only `met` goals (1 of 4 here), in words; the ring is decorative.
    expect(summary.querySelector('[data-testid="scene-review-count"]')?.textContent).toBe('scenes.goalsMet:{"met":1,"total":4}');
    const ring = summary.querySelector('[data-testid="scene-review-ring"]')!;
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    expect(ring.getAttribute('data-share')).toBe('0.25');
    expect(summary.querySelector('[data-testid="scene-review-last-time"]')).not.toBeNull();
  });

  it('0.6: no result and no goals, no summary card; a result alone has no ring and no count', async () => {
    m.review.mockResolvedValue(ok({ ...READY, result: null, goals: null }));
    await mountReview();
    expect(q('scene-review-summary')).toBeNull();
    m.review.mockResolvedValue(ok({ ...READY, goals: null }));
    await act(async () => root.render(<SceneReview locale="zh" sessionId="ss2" />));
    await settle();
    expect(q('scene-review-summary')).not.toBeNull();
    expect(q('scene-review-ring')).toBeNull();
    expect(q('scene-review-count')).toBeNull();
  });

  it('0.6: the user own line is a quote; "never said" and "unknown" are not', async () => {
    m.review.mockResolvedValue(ok(READY));
    await mountReview();
    const ev = qa('scene-review-goal').map((g) => g.querySelector('[data-testid="scene-review-evidence"]')!);
    expect(ev.map((e) => e.tagName)).toEqual(['BLOCKQUOTE', 'BLOCKQUOTE', 'P', 'P']);
    expect(ev[0].getAttribute('lang')).toBe('en');
    // The bar is on the leading edge: logical sides, so it follows the reading direction (#338 R1).
    expect(ev[0].className).toMatch(/(^|\s)border-s-2(\s|$)/);
    expect(ev[0].className).not.toMatch(/border-l-|(^|\s)pl-/);
    // Every level drawn the same apart from its mark and words: one chip class.
    const chips = qa('scene-review-level').map((c) => c.className);
    expect(new Set(chips).size).toBe(1);
  });

  it('0.6: again is the primary action, other stays outlined; fixes not struck through; expressions are chips', async () => {
    setFinishedScene({ sessionId: 'ss1', cardKey: 'team_meeting_b1', lastResult: null });
    m.review.mockResolvedValue(ok(READY));
    await mountReview();
    expect(q('scene-review-again')?.className).toContain('from-radio-accent-start');
    expect(q('scene-review-other')?.className).toContain('border-radio-muted');
    expect(q('scene-review-other')?.className).not.toContain('from-radio-accent-start');
    expect(q('scene-review-fixes')?.innerHTML).not.toMatch(/line-through|<s>|<del>/);
    expect(q('scene-review-better')?.className).toContain('font-semibold');
    expect(q('scene-review-expression')?.tagName).toBe('LI');
    expect(q('scene-review-expression')?.querySelector('a,button')).toBeNull();
    expect(lightLookClasses(container)).toEqual([]);
  });
});

// KAZI-1715 (kazispace-ui mic-settings.md): with Hold to record on, a press under half a second is not speech. It
// must not reach the server as an empty attempt: three of those end the scene.
describe('Hold to record: a press too short to be speech', () => {
  const press = (type: string) =>
    act(async () => void q('scene-mic')!.dispatchEvent(new MouseEvent(type, { bubbles: true })));
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem(VOICE_SETTINGS_KEY);
  });

  it('drops the recording: no upload, back to talk, the hold hint shows', async () => {
    let now = 5_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    setVoiceSettings({ holdToRecord: true });
    useUIStore.setState({ toast: null } as never);
    m.mic.cancel.mockReturnValue(true);
    await mount();
    await played();
    await press('pointerdown');
    await settle();
    expect(phase()).toBe('recording');
    now += 200;
    await press('pointerup');
    await settle();
    expect(m.mic.cancel).toHaveBeenCalledTimes(1);
    expect(m.mic.done).not.toHaveBeenCalled();
    // The turn opened with the microphone is stopped and never finished: nothing reaches the server.
    expect(m.uploads.map((u) => [u.finishes, u.stopped])).toEqual([[0, true]]);
    expect(phase()).toBe('talk');
    expect(useUIStore.getState().toast?.message).toBe('voice.holdHint');
  });
});

