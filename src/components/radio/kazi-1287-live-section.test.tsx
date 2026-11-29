/**
 * @vitest-environment jsdom
 *
 * KAZI-1287 F1 — the radio home's Live section (kazispace-ui live-room.md 0.3, Who sees it · Radio
 * home: the Live section · The disclaimer · Starting a session).
 *
 * KAZI-1521 (live-room.md 0.15, D49): the section is one compact card that opens the Live picker; the hosts,
 * the topics, Start and the disclaimer are on the picker.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  home: vi.fn(),
  ack: vi.fn(),
  start: vi.fn(),
  end: vi.fn(),
  unlock: vi.fn(),
  setStarted: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: m.push }) }));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof m.toast }) => unknown) => select({ showToast: m.toast }),
}));
vi.mock('@/lib/radio/live-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/live-api')>()),
  getLiveHome: m.home,
  ackLiveDisclaimer: m.ack,
  startLiveSession: m.start,
  sendLiveEnd: m.end,
}));
vi.mock('@/lib/radio/live-session', () => ({ unlockLiveAudio: m.unlock, setStartedLiveSession: m.setStarted }));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));

import { LivePicker, LiveSection, resetLiveRefused, topicsForHost } from '@/components/radio/live-section';
import { resetRadioCoverFailures } from '@/components/radio/radio-cover';

const HOSTS = [
  { key: 'warm', name: 'Warm host', voice_id: 'zh_f1' },
  { key: 'clear', name: 'Clear host', voice_id: 'zh_m1' },
];
const TOPICS = [
  { id: 't1', title_zh: '今天的饭', question_en: 'What did you eat today?', hosts: ['warm'] },
  { id: 't2', title_zh: '今天的路', question_en: 'How did you get home?', hosts: ['warm', 'clear'] },
  { id: 't3', title_zh: '今天的人', question_en: 'Who did you talk to?', hosts: ['clear'] },
];
const LIMITS = { record_max_ms: 72000, chunk_max_ms: 20000, chunks_max: 4 };
const HOME = {
  hosts: HOSTS,
  topics: TOPICS,
  sessions_left_today: 2,
  availability: { asr: true, tts: true, llm: true },
  disclaimer_acked: true,
  open_session_id: null as string | null,
  limits: LIMITS,
};
const SESSION = { session_id: 'ls1', host: 'warm', topic_id: 't1', status: 'open', opening: [], acks: [], limits: LIMITS };
const ok = <T,>(data: T) => ({ success: true, status: 200, data });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode, error: errorCode ?? 'x' });

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
/** The accessible name from aria-labelledby: the referenced elements' text, in order, empty ones left out. */
const nameOf = (el: HTMLElement) =>
  (el.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
    .filter(Boolean)
    .join(', ');
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = async (el: Element | null) => {
  expect(el).not.toBeNull();
  await act(async () => (el as HTMLElement).click());
  await settle();
};

let client: QueryClient;
async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
  await settle();
}
/** The radio home's Live card. */
const mount = () => render(<LiveSection locale="zh" />);
/** The Live picker. */
const mountPicker = (locale = 'zh') => render(<LivePicker locale={locale} />);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  m.home.mockResolvedValue(ok(HOME));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  resetLiveRefused();
  resetRadioCoverFailures();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Who sees it', () => {
  it.each([
    ['switched off (404)', fail(404)],
    ['not in the radio audience (403)', fail(403, 'radio_not_in_audience')],
    ['not Pro (403)', fail(403, 'radio_pro_required')],
    ['no speech recognition here', ok({ ...HOME, availability: { asr: false, tts: true, llm: true } })],
    ['no voice here', ok({ ...HOME, availability: { asr: true, tts: false, llm: true } })],
    ["no host's model here", ok({ ...HOME, availability: { asr: true, tts: true, llm: false } })],
  ])('%s: no Live section, nothing says it exists', async (_, res) => {
    m.home.mockResolvedValue(res);
    await mount();
    expect(q('radio-home-live')).toBeNull();
  });

  it('cannot be read: an inline error with retry; the retry reads it again', async () => {
    m.home.mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(ok(HOME));
    await mount();
    expect(q('radio-live-error')?.textContent).toContain('states.retry');
    expect(q('radio-live-choose')).toBeNull();
    await click(q('radio-live-error')!.querySelector('button'));
    expect(m.home).toHaveBeenCalledTimes(2);
    expect(q('radio-live-choose')).not.toBeNull();
  });

  it('loading: a skeleton, never an action drawn first', async () => {
    m.home.mockReturnValue(new Promise(() => undefined));
    await mount();
    expect(q('radio-live-loading')).not.toBeNull();
    expect(q('radio-live-choose')).toBeNull();
  });
});

describe('the Live section: one compact card (KAZI-1521, D49)', () => {
  it('title, line, sessions left and Choose a topic; the whole card is one link to the picker', async () => {
    await mount();
    const card = q('radio-home-live')!;
    expect(card.tagName).toBe('A');
    expect(card.getAttribute('href')).toBe('/zh/radio/live/choose');
    expect(nameOf(card)).toBe('radio.live.section, radio.live.choose');
    expect(card.textContent).toContain('radio.live.subtitle');
    expect(q('radio-live-left')?.textContent).toBe('radio.live.left:{"n":2}');
    expect(q('radio-live-choose')?.textContent).toBe('radio.live.choose');
  });

  it('never shows the hosts, the topics or Start', async () => {
    await mount();
    expect(qa('radio-live-host')).toHaveLength(0);
    expect(qa('radio-live-topic')).toHaveLength(0);
    expect(q('radio-live-start')).toBeNull();
  });

  it('0 sessions left: radio.live.noneLeft, and the card still opens the picker', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, sessions_left_today: 0 }));
    await mount();
    expect(q('radio-live-left')?.textContent).toBe('radio.live.noneLeft');
    expect(q('radio-home-live')?.getAttribute('href')).toBe('/zh/radio/live/choose');
  });

  it('no topic for any host: radio.live.empty, and the card is not a link', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, topics: [] }));
    await mount();
    expect(q('radio-live-empty')?.textContent).toBe('radio.live.empty');
    expect(q('radio-home-live')?.tagName).toBe('SECTION');
    expect(q('radio-live-choose')).toBeNull();
  });

  it('an unfinished session is ended once, not resumed, and nothing is shown for it', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, open_session_id: 'old1' }));
    await mount();
    expect(m.end).toHaveBeenCalledTimes(1);
    expect(m.end).toHaveBeenCalledWith('old1');
    expect(q('radio-home-live')!.textContent).not.toContain('old1');
  });
});

describe('the Live card cover (KAZI-1524, live-room.md 0.16, D50)', () => {
  const cover = () => container.querySelector('[data-testid="radio-home-live"] [data-testid="radio-cover"]') as HTMLElement;

  it('no cover yet: the Live gradient with a microphone, no badge, and the name without the AI line', async () => {
    await mount();
    expect(cover().getAttribute('data-kind')).toBe('live');
    expect(cover().getAttribute('data-image')).toBe('false');
    expect(cover().className).toContain('from-radio-accent-start');
    expect(q('radio-cover-ai')).toBeNull();
    expect(nameOf(q('radio-home-live')!)).toBe('radio.live.section, radio.live.choose');
  });

  it('an image where the region labels: the AI badge, and radio.player.aigcCover in the name after the title', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, cover_url: 'https://img/live.png', availability: { ...HOME.availability, aigc_label: true } }));
    await mount();
    expect(cover().getAttribute('data-image')).toBe('true');
    expect(cover().querySelector('img')?.getAttribute('src')).toBe('https://img/live.png');
    expect(q('radio-cover-ai')?.textContent).toBe('AI');
    expect(nameOf(q('radio-home-live')!)).toBe('radio.live.section, radio.player.aigcCover, radio.live.choose');
  });

  it('an image where the region does not label: no badge, and no AI line in the name', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, cover_url: 'https://img/live.png' }));
    await mount();
    expect(cover().getAttribute('data-image')).toBe('true');
    expect(q('radio-cover-ai')).toBeNull();
    expect(nameOf(q('radio-home-live')!)).toBe('radio.live.section, radio.live.choose');
  });

  it('no topics: the cover stays (only the action gives way to radio.live.empty); the card is not a link (#326 R1 ①)', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, topics: [], cover_url: 'https://img/live.png' }));
    await mount();
    expect(q('radio-home-live')?.tagName).toBe('SECTION');
    expect(q('radio-live-empty')?.textContent).toBe('radio.live.empty');
    expect(cover().getAttribute('data-image')).toBe('true');
  });

  it('no topics where the region labels: the AI line is read right after the title (ui#118 R1 ②)', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, topics: [], cover_url: 'https://img/live.png', availability: { ...HOME.availability, aigc_label: true } }));
    await mount();
    const title = q('radio-home-live')!.querySelector('h2')!;
    const note = q('radio-cover-ai-label')!;
    expect(note.textContent).toBe('radio.player.aigcCover');
    expect(title.nextElementSibling).toBe(note);
  });

  it('no topics where the region does not label: no AI line (#329 R1 nit)', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, topics: [], cover_url: 'https://img/live.png', availability: { ...HOME.availability, aigc_label: false } }));
    await mount();
    expect(cover().getAttribute('data-image')).toBe('true');
    expect(q('radio-cover-ai-label')).toBeNull();
  });

  it('a failed load falls back to the gradient, and the AI line leaves the name with the badge', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, cover_url: 'https://img/gone.png', availability: { ...HOME.availability, aigc_label: true } }));
    await mount();
    await act(async () => cover().querySelector('img')!.dispatchEvent(new Event('error')));
    expect(cover().getAttribute('data-image')).toBe('false');
    expect(q('radio-cover-ai')).toBeNull();
    expect(nameOf(q('radio-home-live')!)).toBe('radio.live.section, radio.live.choose');
  });
});

describe('the Live picker (KAZI-1521)', () => {
  it('back to the radio home; title, sessions left; reads GET live/home itself', async () => {
    await mountPicker();
    expect(m.home).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('radio.live.section');
    expect(container.querySelector('a[href="/zh/radio"]')?.textContent).toContain('studio.sections.radio');
    expect(q('radio-live-left')?.textContent).toBe('radio.live.left:{"n":2}');
  });

  it("one host is always selected (the first); the topics are that host's, in the server's order", async () => {
    await mountPicker();
    const hosts = qa('radio-live-host');
    expect(hosts.map((h) => h.textContent)).toEqual(['Warm host', 'Clear host']);
    expect(hosts.map((h) => h.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(qa('radio-live-topic').map((t) => t.textContent)).toEqual([
      '今天的饭radio.live.question: What did you eat today?',
      '今天的路radio.live.question: How did you get home?',
    ]);
    expect(qa('radio-live-topic').map((t) => t.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('changing host shows its topics and selects the first of them', async () => {
    await mountPicker();
    await click(qa('radio-live-topic')[1]);
    await click(qa('radio-live-host')[1]);
    const topics = qa('radio-live-topic');
    expect(topics.map((t) => t.textContent?.slice(0, 4))).toEqual(['今天的路', '今天的人']);
    expect(topics.map((t) => t.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('topicsForHost keeps the server order and only the topics the host can open', () => {
    expect(topicsForHost(TOPICS, 'clear').map((t) => t.id)).toEqual(['t2', 't3']);
    expect(topicsForHost(TOPICS, null)).toEqual([]);
  });

  it('no topic for any host: radio.live.empty, no host chips and no Start', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, topics: [] }));
    await mountPicker();
    expect(q('radio-live-empty')?.textContent).toBe('radio.live.empty');
    expect(qa('radio-live-host')).toHaveLength(0);
    expect(q('radio-live-start')).toBeNull();
  });

  it('0 sessions left: radio.live.noneLeft and Start disabled', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, sessions_left_today: 0 }));
    await mountPicker();
    expect(q('radio-live-left')?.textContent).toBe('radio.live.noneLeft');
    expect((q('radio-live-start') as HTMLButtonElement).disabled).toBe(true);
  });

  it('loading: a skeleton, never a Start button drawn first', async () => {
    m.home.mockReturnValue(new Promise(() => undefined));
    await mountPicker();
    expect(q('radio-live-loading')).not.toBeNull();
    expect(q('radio-live-start')).toBeNull();
  });

  it('cannot be read: an inline error with retry; the retry reads it again', async () => {
    m.home.mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(ok(HOME));
    await mountPicker();
    expect(q('radio-live-error')?.textContent).toContain('states.retry');
    await click(q('radio-live-error')!.querySelector('button'));
    expect(q('radio-live-start')).not.toBeNull();
  });

  it.each([
    ['switched off (404)', fail(404)],
    ['the radio closed (403)', fail(403, 'radio_not_in_audience')],
    ['not available here', ok({ ...HOME, availability: { asr: false, tts: true, llm: true } })],
  ])('%s: back to the radio home; the picker is not an entry that does not work', async (_, res) => {
    m.home.mockResolvedValue(res);
    await mountPicker();
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
    expect(q('radio-live-start')).toBeNull();
  });

  it('an English interface: back to the radio home, and GET live/home is never asked (KAZI-1442)', async () => {
    await mountPicker('en');
    expect(m.replace).toHaveBeenCalledWith('/en/radio');
    expect(m.home).not.toHaveBeenCalled();
  });

  it('an unfinished session is ended once here too', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, open_session_id: 'old2' }));
    await mountPicker();
    expect(m.end).toHaveBeenCalledWith('old2');
  });

  it('the card and then the picker see the same left-open session: end is sent once per visit (#325 R1 ②)', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, open_session_id: 'old3' }));
    await mount();
    await mountPicker();
    expect(m.end).toHaveBeenCalledTimes(1);
  });
});

describe('Starting a session', () => {
  it('Start unlocks audio in the tap, then 200 opens the Live screen with the session and host', async () => {
    m.start.mockResolvedValue(ok(SESSION));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.unlock).toHaveBeenCalledTimes(1);
    const body = m.start.mock.calls[0][0];
    expect(body).toMatchObject({ host: 'warm', topic_id: 't1' });
    expect(body.request_id).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
    expect(m.setStarted).toHaveBeenCalledWith({ session: SESSION, host: HOSTS[0], aigcLabel: false });
    expect(m.replace).toHaveBeenCalledWith('/zh/radio/live');
  });

  it('KAZI-1242: availability.aigc_label is handed to the Live screen (the rhythm before the opening)', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, availability: { ...HOME.availability, aigc_label: true } }));
    m.start.mockResolvedValue(ok(SESSION));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.setStarted).toHaveBeenCalledWith({ session: SESSION, host: HOSTS[0], aigcLabel: true });
  });

  it('a network error keeps the request: the next Start resends the same request_id', async () => {
    m.start.mockResolvedValueOnce(fail(0, 'NETWORK_ERROR')).mockResolvedValueOnce(ok(SESSION));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.toast).toHaveBeenCalledWith('states.retry', 'error');
    await click(q('radio-live-start'));
    expect(m.start.mock.calls[1][0].request_id).toBe(m.start.mock.calls[0][0].request_id);
    expect(m.replace).toHaveBeenCalledTimes(1);
  });

  it('a new choice is a new request', async () => {
    m.start.mockResolvedValueOnce(fail(0, 'NETWORK_ERROR')).mockResolvedValueOnce(ok(SESSION));
    await mountPicker();
    await click(q('radio-live-start'));
    await click(qa('radio-live-topic')[1]);
    await click(q('radio-live-start'));
    expect(m.start.mock.calls[1][0].request_id).not.toBe(m.start.mock.calls[0][0].request_id);
  });

  it('409 live_daily_limit: a toast with noneLeft, and the picker reloads', async () => {
    m.start.mockResolvedValue(fail(409, 'live_daily_limit'));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.toast).toHaveBeenCalledWith('radio.live.noneLeft');
    expect(m.home).toHaveBeenCalledTimes(2);
  });

  it('409 request_reused: the picker reloads and nothing else is shown', async () => {
    m.start.mockResolvedValue(fail(409, 'request_reused'));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.toast).not.toHaveBeenCalled();
    expect(m.home).toHaveBeenCalledTimes(2);
  });

  it('503 live_unavailable: a toast, and the picker reloads (now unavailable: back to the radio home)', async () => {
    m.start.mockResolvedValue(fail(503, 'live_unavailable'));
    m.home.mockResolvedValueOnce(ok(HOME)).mockResolvedValueOnce(fail(404));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.toast).toHaveBeenCalledWith('radio.live.unavailable');
    expect(m.home).toHaveBeenCalledTimes(2);
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
  });

  it('403 live_refused: a toast, back to the radio home, and the Live section hidden for the rest of the visit', async () => {
    m.start.mockResolvedValue(fail(403, 'live_refused'));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.toast).toHaveBeenCalledWith('radio.live.unavailable');
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
    // The radio home in the same visit: no Live section, even though GET live/home would show it.
    await mount();
    expect(q('radio-home-live')).toBeNull();
  });

  it.each(['radio_not_in_audience', 'radio_pro_required'])('403 %s: back to the radio home, which follows the radio rules', async (code) => {
    m.start.mockResolvedValue(fail(403, code));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
    expect(m.toast).not.toHaveBeenCalled();
  });

  it('the radio home reads its status again on the way back (#325 R1 ①): a radio 403 is not hidden by a 15 s cache', async () => {
    client.setQueryData(['radio-home'], { access: 'open', home: {} });
    m.start.mockResolvedValue(fail(403, 'radio_pro_required'));
    await mountPicker();
    expect(client.getQueryState(['radio-home'])?.isInvalidated).toBe(false);
    await click(q('radio-live-start'));
    expect(client.getQueryState(['radio-home'])?.isInvalidated).toBe(true);
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
  });

  it('a picker that finds Live Room hidden also makes the radio home read again', async () => {
    client.setQueryData(['radio-home'], { access: 'open', home: {} });
    m.home.mockResolvedValue(fail(403, 'radio_not_in_audience'));
    await mountPicker();
    expect(client.getQueryState(['radio-home'])?.isInvalidated).toBe(true);
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
  });

  it('404: Live Room was switched off; back to the radio home, where the section is gone', async () => {
    m.start.mockResolvedValue(fail(404));
    m.home.mockResolvedValueOnce(ok(HOME)).mockResolvedValue(fail(404));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.replace).toHaveBeenCalledWith('/zh/radio');
    await mount();
    expect(q('radio-home-live')).toBeNull();
  });

  it('422 invalid_request (a bug): a toast, nothing else changes', async () => {
    m.start.mockResolvedValue(fail(422, 'invalid_request'));
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.toast).toHaveBeenCalledWith('radio.live.unavailable');
    expect(m.home).toHaveBeenCalledTimes(1);
    expect(q('radio-live-start')).not.toBeNull();
  });
});

describe('The disclaimer', () => {
  beforeEach(() => m.home.mockResolvedValue(ok({ ...HOME, disclaimer_acked: false })));

  it('the first Start opens the sheet instead of starting; the whole text, help above the buttons', async () => {
    await mountPicker();
    await click(q('radio-live-start'));
    expect(m.start).not.toHaveBeenCalled();
    const sheet = q('radio-live-disclaimer')!;
    for (const k of ['title', 'what', 'not', 'help', 'agree', 'later']) expect(sheet.textContent).toContain(`radio.live.disclaimer.${k}`);
    const help = q('radio-live-disclaimer-help')!;
    expect(help.compareDocumentPosition(q('radio-live-disclaimer-agree')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(sheet);
  });

  it('Not now: nothing is sent; the sheet opens again at the next Start', async () => {
    await mountPicker();
    await click(q('radio-live-start'));
    await click(q('radio-live-disclaimer-later'));
    expect(q('radio-live-disclaimer')).toBeNull();
    expect(m.ack).not.toHaveBeenCalled();
    await click(q('radio-live-start'));
    expect(q('radio-live-disclaimer')).not.toBeNull();
    expect(m.start).not.toHaveBeenCalled();
  });

  it('Agree: POST disclaimer, then the session starts with the host and topic selected', async () => {
    m.ack.mockResolvedValue({ success: true, status: 204 });
    m.start.mockResolvedValue(ok(SESSION));
    await mountPicker();
    await click(qa('radio-live-topic')[1]);
    await click(q('radio-live-start'));
    await click(q('radio-live-disclaimer-agree'));
    expect(m.ack).toHaveBeenCalledTimes(1);
    expect(m.start.mock.calls[0][0]).toMatchObject({ host: 'warm', topic_id: 't2' });
    expect(m.replace).toHaveBeenCalledWith('/zh/radio/live');
    expect(q('radio-live-disclaimer')).toBeNull();
  });

  it('the acknowledgement fails: the sheet stays with an inline error and retry; nothing starts', async () => {
    m.ack.mockResolvedValueOnce(fail(503)).mockResolvedValueOnce({ success: true, status: 204 });
    m.start.mockResolvedValue(ok(SESSION));
    await mountPicker();
    await click(q('radio-live-start'));
    await click(q('radio-live-disclaimer-agree'));
    expect(q('radio-live-disclaimer-error')?.textContent).toContain('states.retry');
    expect(m.start).not.toHaveBeenCalled();
    await click(q('radio-live-disclaimer-error')!.querySelector('button'));
    expect(m.start).toHaveBeenCalledTimes(1);
  });

  it('409 disclaimer_required: the sheet; after Agree the same request is sent again', async () => {
    m.home.mockResolvedValue(ok(HOME));
    m.start.mockResolvedValueOnce(fail(409, 'disclaimer_required')).mockResolvedValueOnce(ok(SESSION));
    m.ack.mockResolvedValue({ success: true, status: 204 });
    await mountPicker();
    await click(q('radio-live-start'));
    expect(q('radio-live-disclaimer')).not.toBeNull();
    await click(q('radio-live-disclaimer-agree'));
    expect(m.start).toHaveBeenCalledTimes(2);
    expect(m.start.mock.calls[1][0].request_id).toBe(m.start.mock.calls[0][0].request_id);
  });
});
