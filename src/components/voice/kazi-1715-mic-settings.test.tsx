/**
 * @vitest-environment jsdom
 *
 * KAZI-1715 — every mic gets a small arrow beside it that opens the shared mic settings: recognition language
 * (Auto or a list) and Hold to record (off by default: tap to start, tap again to send).
 * Covers the arrow menu, the chat / exam mic in both modes (the hold cases carry over KAZI-1713's iPad fixes),
 * the radio mic in hold mode, and the press hook used by the Live room and Scenes.
 */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MIN_HOLD_MS, VoiceRecordButton } from '@/components/chat/voice-record-button';
import { MicButton, type MicButtonState } from '@/components/radio/voice-parts';
import { useHoldPress } from '@/components/voice/use-hold-press';
import { VoiceSettingsMenu } from '@/components/voice/voice-settings-menu';
import { useUIStore } from '@/lib/store';
import { getVoiceSettings, setVoiceSettings, VOICE_SETTINGS_KEY } from '@/lib/voice/settings';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

let recorders: FakeRecorder[] = [];
class FakeRecorder {
  static isTypeSupported = (m: string) => m === 'audio/mp4';
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    recorders.push(this);
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['sound'], { type: 'audio/mp4' }) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const getUserMedia = vi.fn();
const onRecordComplete = vi.fn();
let now = 1_000_000;
let box: HTMLDivElement;
let root: Root;

async function show(node: React.ReactNode, locale: 'en' | 'zh' = 'zh') {
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : zh} timeZone="UTC">
        {node}
      </NextIntlClientProvider>
    )
  );
}
const q = (id: string) => box.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const fire = (el: EventTarget, type: string) => el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
const pointer = (el: EventTarget, type: string) => el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
const click = async (el: Element) => act(async () => void fire(el, 'click'));
const mic = () => q('voice-mic')!.querySelector('button')!;
const overlay = () => q('voice-recording-overlay');
const toast = () => useUIStore.getState().toast?.message;

function goTo(search: string) {
  window.history.replaceState(null, '', `/${search}`);
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  goTo('');
  recorders = [];
  stopTrack.mockReset();
  onRecordComplete.mockReset();
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('AudioContext', undefined);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  useUIStore.setState({ toast: null } as never);
  box = document.createElement('div');
  document.body.appendChild(box);
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  goTo('');
});

// ── the arrow menu ─────────────────────────────────────────────────────────────────────────────────────────────
describe('the arrow beside the mic', () => {
  it('opens a menu with Language (Auto + the list) and Hold to record', async () => {
    await show(<VoiceSettingsMenu />);
    const arrow = q('voice-settings-toggle')!;
    expect(arrow.getAttribute('aria-label')).toBe('麦克风设置');
    expect(q('voice-settings-menu')).toBeNull();
    await click(arrow);
    expect(q('voice-settings-menu')).not.toBeNull();
    for (const l of ['auto', 'en', 'zh', 'ru', 'kk', 'uz']) expect(q(`voice-language-${l}`)).not.toBeNull();
    expect(q('voice-language-auto')!.getAttribute('aria-checked')).toBe('true');
    expect(q('voice-hold-to-record')!.getAttribute('aria-checked')).toBe('false');
  });

  it('picking a language saves it for every mic and closes the menu', async () => {
    await show(<VoiceSettingsMenu />);
    await click(q('voice-settings-toggle')!);
    await click(q('voice-language-ru')!);
    expect(getVoiceSettings().language).toBe('ru');
    expect(q('voice-settings-menu')).toBeNull();
    await click(q('voice-settings-toggle')!);
    expect(q('voice-language-ru')!.getAttribute('aria-checked')).toBe('true');
  });

  it('Hold to record toggles and is remembered on the device', async () => {
    await show(<VoiceSettingsMenu />);
    await click(q('voice-settings-toggle')!);
    await click(q('voice-hold-to-record')!);
    expect(getVoiceSettings().holdToRecord).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(VOICE_SETTINGS_KEY)!).holdToRecord).toBe(true);
    expect(q('voice-hold-to-record')!.getAttribute('aria-checked')).toBe('true');
  });

  it('China site: only Hold to record (no language choice)', async () => {
    goTo('?site=cn');
    await show(<VoiceSettingsMenu />);
    await click(q('voice-settings-toggle')!);
    expect(q('voice-language-auto')).toBeNull();
    expect(q('voice-hold-to-record')).not.toBeNull();
  });

  it('a mic that is not transcribed (message attachment): only Hold to record', async () => {
    await show(<VoiceSettingsMenu transcribes={false} />);
    await click(q('voice-settings-toggle')!);
    expect(q('voice-language-auto')).toBeNull();
    expect(q('voice-hold-to-record')).not.toBeNull();
  });

  it('Escape and a press outside close it', async () => {
    await show(<VoiceSettingsMenu />);
    await click(q('voice-settings-toggle')!);
    await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(q('voice-settings-menu')).toBeNull();
    await click(q('voice-settings-toggle')!);
    await act(async () => void fire(document.body, 'mousedown'));
    expect(q('voice-settings-menu')).toBeNull();
  });

  it('Escape returns focus to the arrow (mic-settings.md)', async () => {
    await show(<VoiceSettingsMenu />);
    await click(q('voice-settings-toggle')!);
    (q('voice-hold-to-record') as HTMLElement).focus();
    await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(document.activeElement).toBe(q('voice-settings-toggle'));
  });

  it('the arrow has a 44 × 44px tap area that grows away from the microphone', async () => {
    await show(<VoiceSettingsMenu />);
    const cls = q('voice-settings-toggle')!.className;
    // h-8 (32) + 2 × 1.5 (6) = 44 tall; w-5 (20) + left 1 (4) + right 5 (20) = 44 wide.
    for (const c of ['h-8', 'w-5', 'before:-inset-y-1.5', 'before:-left-1', 'before:-right-5']) expect(cls).toContain(c);
  });
});

// ── chat composer / exam speaking question ─────────────────────────────────────────────────────────────────────
describe('chat / exam mic, Hold to record off (default): tap, tap', () => {
  it('reads 「点击录音」 with the arrow beside it; the icon is not the muted grey', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} withLabel />);
    expect(q('voice-mic')!.getAttribute('data-mode')).toBe('tap');
    expect(mic().textContent).toBe('点击录音');
    expect(mic().className).not.toContain('text-workspace-muted');
    expect(q('voice-settings-toggle')).not.toBeNull();
  });

  it('tap starts; Send sends', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await click(mic());
    expect(overlay()!.textContent).toContain('点击发送');
    now += 2000;
    await click(q('voice-send')!);
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
    expect(overlay()).toBeNull();
  });

  it('Hold to record turned on in another tab mid-recording: this recording keeps its Send / Cancel', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await click(mic());
    expect(q('voice-send')).not.toBeNull();
    await act(async () => void setVoiceSettings({ holdToRecord: true }));
    expect(q('voice-send')).not.toBeNull();
    now += 2000;
    await click(q('voice-send')!);
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
    // The next recording uses the new setting.
    expect(q('voice-mic')!.getAttribute('data-mode')).toBe('hold');
  });

  it('a second tap on the mic also sends', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await click(mic());
    await click(mic());
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
  });

  it('Cancel drops it: nothing sent, microphone released', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await click(mic());
    await click(q('voice-cancel')!);
    expect(onRecordComplete).not.toHaveBeenCalled();
    expect(recorders[0].state).toBe('inactive');
    expect(stopTrack).toHaveBeenCalled();
    expect(overlay()).toBeNull();
  });

  it('a double tap while the microphone opens starts one recording, not two', async () => {
    let grant!: (s: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((r) => (grant = r)));
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await click(mic());
    await click(mic());
    await act(async () => grant({ getTracks: () => [{ stop: stopTrack }] }));
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(overlay()).not.toBeNull();
  });

  it('English: "Tap to record"', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} withLabel />, 'en');
    expect(mic().textContent).toBe('Tap to record');
  });
});

describe('chat / exam mic, Hold to record on (KAZI-1713 iPad fixes kept)', () => {
  beforeEach(() => void setVoiceSettings({ holdToRecord: true }));

  it('reads 「按住说话」', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} withLabel />);
    expect(q('voice-mic')!.getAttribute('data-mode')).toBe('hold');
    expect(mic().textContent).toBe('按住说话');
  });

  it('a click does nothing in hold mode (no tap-to-start)', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await click(mic());
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  // KAZI-1715 executor write-back 18394: on desktop a mouse slid up and released still sent the clip, while the
  // overlay says 「上滑取消」.
  it('mouse: drag up while held ⇒ 「松手取消」; released there ⇒ nothing sent, microphone released', async () => {
    const at = (type: string, y: number, el: EventTarget = window) =>
      act(async () => void el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientY: y })));
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await at('mousedown', 500, mic());
    now += MIN_HOLD_MS + 1500;
    await at('mousemove', 480);
    expect(overlay()!.textContent).toContain('松手发送');
    await at('mousemove', 400);
    expect(overlay()!.textContent).toContain('松手取消');
    await at('mouseup', 400);
    expect(onRecordComplete).not.toHaveBeenCalled();
    expect(recorders[0].state).toBe('inactive');
    expect(stopTrack).toHaveBeenCalled();
    expect(overlay()).toBeNull();
  });

  it('mouse: dragged up then back down before release ⇒ sent', async () => {
    const at = (type: string, y: number, el: EventTarget = window) =>
      act(async () => void el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientY: y })));
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await at('mousedown', 500, mic());
    now += MIN_HOLD_MS + 1500;
    await at('mousemove', 400);
    await at('mousemove', 495);
    expect(overlay()!.textContent).toContain('松手发送');
    await at('mouseup', 495, mic());
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
  });

  it('hold, then release ⇒ the clip is sent', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await act(async () => void fire(mic(), 'mousedown'));
    expect(overlay()!.textContent).toContain('松手发送');
    now += MIN_HOLD_MS + 1500;
    await act(async () => void fire(mic(), 'mouseup'));
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
    expect(overlay()).toBeNull();
  });

  it('released off the button (anywhere on the page) still ends it — no run to the cap', async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await act(async () => void fire(mic(), 'mousedown'));
    now += 2000;
    await act(async () => void fire(document.body, 'mouseup'));
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
    expect(recorders[0].state).toBe('inactive');
  });

  it('a tap released before the microphone opens ⇒ nothing recording, nothing sent, the hold hint shown', async () => {
    let grant!: (s: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((r) => (grant = r)));
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await act(async () => void fire(mic(), 'mousedown'));
    await act(async () => void fire(mic(), 'mouseup'));
    await act(async () => grant({ getTracks: () => [{ stop: stopTrack }] }));
    expect(overlay()).toBeNull();
    expect(recorders[0]?.state ?? 'inactive').toBe('inactive');
    expect(stopTrack).toHaveBeenCalled();
    expect(onRecordComplete).not.toHaveBeenCalled();
    expect(toast()).toBe('按住说话，松手发送');
  });

  it(`a press shorter than ${MIN_HOLD_MS} ms ⇒ cancelled with the hint, not an empty upload`, async () => {
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} />);
    await act(async () => void fire(mic(), 'mousedown'));
    now += MIN_HOLD_MS - 100;
    await act(async () => void fire(window, 'mouseup'));
    expect(onRecordComplete).not.toHaveBeenCalled();
    expect(recorders[0].state).toBe('inactive');
    expect(toast()).toBe('按住说话，松手发送');
  });
});

describe('chat / exam mic, a problem says which one', () => {
  it('refused ⇒ 「麦克风权限被拒绝」 written next to the mic, and a tap says it too', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await show(<VoiceRecordButton onRecordComplete={onRecordComplete} withLabel />);
    await click(mic());
    const errorButton = box.querySelector<HTMLElement>('[data-error]')!;
    expect(errorButton.getAttribute('data-error')).toBe('microphone_denied');
    expect(errorButton.textContent).toBe('麦克风权限被拒绝');
    await click(errorButton);
    expect(toast()).toBe('麦克风权限被拒绝');
    expect(q('voice-settings-toggle')).not.toBeNull();
  });
});

// ── radio players ──────────────────────────────────────────────────────────────────────────────────────────────
describe('radio mic', () => {
  const onTap = vi.fn();
  const onDone = vi.fn();
  const onCancel = vi.fn();
  const onHoldStart = vi.fn();
  const onHoldEnd = vi.fn<() => 'sent' | 'dropped'>();
  const radio = (state: MicButtonState) => (
    <MicButton
      state={state}
      level={0}
      windowMs={null}
      choiceCount={0}
      slow={false}
      onTap={onTap}
      onDone={onDone}
      onCancel={onCancel}
      onHoldStart={onHoldStart}
      onHoldEnd={onHoldEnd}
    />
  );
  beforeEach(() => {
    [onTap, onDone, onCancel, onHoldStart, onHoldEnd].forEach((f) => f.mockReset());
  });

  it('tap mode (default): the arrow is beside it, and a press does not start a hold', async () => {
    await show(radio('ready'));
    expect(box.querySelector('[data-mode]')!.getAttribute('data-mode')).toBe('tap');
    expect(q('voice-settings-toggle')).not.toBeNull();
    await act(async () => void pointer(box.querySelector('[data-testid="radio-mic"] button')!, 'pointerdown'));
    expect(onHoldStart).not.toHaveBeenCalled();
  });

  it('hold mode: press ⇒ hold starts and the mic opens; release ⇒ hold ends', async () => {
    setVoiceSettings({ holdToRecord: true });
    onHoldEnd.mockReturnValue('sent');
    await show(radio('ready'));
    expect(q('radio-mic')!.getAttribute('data-mode')).toBe('hold');
    expect(q('radio-mic-hint')!.textContent).toBe('按住说话');
    await act(async () => void pointer(q('radio-mic-button')!, 'pointerdown'));
    expect(onHoldStart).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledTimes(1);
    await show(radio('recording'));
    expect(q('radio-mic-hint')!.textContent).toBe('松手发送');
    await act(async () => void pointer(q('radio-mic-button')!, 'pointerup'));
    expect(onHoldEnd).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(toast()).toBeUndefined();
  });

  it('hold mode: a release that is dropped (too short / not open yet) cancels and shows the hint', async () => {
    setVoiceSettings({ holdToRecord: true });
    onHoldEnd.mockReturnValue('dropped');
    await show(radio('ready'));
    await act(async () => void pointer(q('radio-mic-button')!, 'pointerdown'));
    await act(async () => void pointer(q('radio-mic-button')!, 'pointerup'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(toast()).toBe('按住说话，松手发送');
  });

  it('hold mode: the pressed button stays the same element from ready to recording', async () => {
    setVoiceSettings({ holdToRecord: true });
    await show(radio('ready'));
    const before = q('radio-mic-button');
    await show(radio('recording'));
    expect(q('radio-mic-button')).toBe(before);
  });
});

// ── Live room / Scenes press hook ──────────────────────────────────────────────────────────────────────────────
describe('useHoldPress (Live room, Scenes, post voice)', () => {
  const onStart = vi.fn();
  const onEnd = vi.fn();
  const onShort = vi.fn();
  let now = 1_000_000;
  let setRecording!: (v: boolean) => void;
  let setInterrupted!: (v: boolean) => void;
  function Harness() {
    const [recording, sr] = useState(false);
    const [interrupted, si] = useState(false);
    setRecording = sr;
    setInterrupted = si;
    const hold = useHoldPress({ recording, interrupted, onStart, onEnd, onShort });
    return <button type="button" data-testid="hold" {...hold} />;
  }
  beforeEach(() => {
    onStart.mockReset();
    onEnd.mockReset();
    onShort.mockReset();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());
  const held = (ms: number) => {
    now += ms;
  };

  it('press starts; release while recording ends', async () => {
    await show(<Harness />);
    await act(async () => void pointer(q('hold')!, 'pointerdown'));
    expect(onStart).toHaveBeenCalledTimes(1);
    await act(async () => setRecording(true));
    held(MIN_HOLD_MS);
    await act(async () => void pointer(q('hold')!, 'pointerup'));
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onShort).not.toHaveBeenCalled();
  });

  it('a release under half a second is not speech: onShort, never onEnd (mic-settings.md "sends nothing")', async () => {
    await show(<Harness />);
    await act(async () => void pointer(q('hold')!, 'pointerdown'));
    await act(async () => setRecording(true));
    held(MIN_HOLD_MS - 1);
    await act(async () => void pointer(q('hold')!, 'pointerup'));
    expect(onShort).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('released before the microphone opened ⇒ it ends as soon as it opens', async () => {
    await show(<Harness />);
    await act(async () => void pointer(q('hold')!, 'pointerdown'));
    held(MIN_HOLD_MS);
    await act(async () => void pointer(q('hold')!, 'pointerup'));
    expect(onEnd).not.toHaveBeenCalled();
    await act(async () => setRecording(true));
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onShort).not.toHaveBeenCalled();
  });

  it('…and a short press released before it opened is dropped as soon as it opens', async () => {
    await show(<Harness />);
    await act(async () => void pointer(q('hold')!, 'pointerdown'));
    held(100);
    await act(async () => void pointer(q('hold')!, 'pointerup'));
    await act(async () => setRecording(true));
    expect(onShort).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('…unless something took over first (explain-first card, blocked-microphone help)', async () => {
    await show(<Harness />);
    await act(async () => void pointer(q('hold')!, 'pointerdown'));
    await act(async () => void pointer(q('hold')!, 'pointerup'));
    await act(async () => setInterrupted(true));
    await act(async () => setRecording(true));
    expect(onEnd).not.toHaveBeenCalled();
    expect(onShort).not.toHaveBeenCalled();
  });
});
