/**
 * @vitest-environment jsdom
 *
 * KAZI-1705 — mystery cases on the radio home: a section only while the server lists some, by series, a card
 * per case with its levels and where the listener is.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ home: vi.fn(), replace: vi.fn(), push: vi.fn(), toast: vi.fn() }));

vi.mock('next-intl', () => ({ useTranslations: (ns: string) => (key: string) => `${ns}.${key}` }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: m.push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof m.toast }) => unknown) => select({ showToast: m.toast }),
}));
vi.mock('@/hooks/use-radio-events', () => ({ useRadioEvents: () => undefined }));
vi.mock('@/lib/radio/events', () => ({ trackRadioEvent: vi.fn(), sendPlayerLeft: vi.fn() }));
vi.mock('@/lib/radio/live-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/live-api')>()),
  getLiveHome: () => Promise.resolve({ success: false, status: 404, error: 'Not Found' }),
}));
vi.mock('@/lib/radio/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/api')>()),
  getRadioHome: m.home,
  getRadioFacets: () => Promise.resolve({ success: false, status: 503, error: 'x' }),
}));

import { RadioHomeScreen, caseStatus } from '@/components/radio/radio-home';
import type { RadioCaseSeries } from '@/lib/radio/case-api';

const HOME = {
  continue_listening: [],
  stories: [],
  programs: [],
  profile: { band: 'B1', en_ratio: 0.4, voice_id: 'en_gb_f1', source: 'override' },
  prefs: { band_override: 'B1', bgm_on: false },
  availability: { tts: true, asr: true, new_render: true },
  voices: ['en_gb_f1'],
  voice_samples: [],
};
const one = (case_id: string, episode: number, over: Partial<RadioCaseSeries['cases'][number]> = {}) => ({
  case_id,
  episode,
  title: `Case ${case_id}`,
  levels: ['A1', 'A2', 'B1'],
  level: 'A2',
  outcome: null,
  in_progress: false,
  ...over,
});
const SERIES: RadioCaseSeries[] = [
  {
    series_id: 'home',
    title: 'At home',
    cases: [one('home_01', 1), one('home_02', 2, { in_progress: true }), one('home_03', 3, { outcome: 'solved' })],
  },
  { series_id: 'dorm', title: 'In the dorm', cases: [one('dorm_01', 1, { outcome: 'wrong', levels: ['B1', 'B2'] }), one('dorm_02', 2, { outcome: 'half' })] },
];

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`));
async function mountHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RadioHomeScreen locale="zh" />
      </QueryClientProvider>
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.stubEnv('NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL', '');
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('mystery cases on the radio home', () => {
  it.each([['absent', {}], ['null', { case_series: null }], ['empty', { case_series: [] }]])(
    'no section while case_series is %s',
    async (_name, over) => {
      m.home.mockResolvedValue({ success: true, data: { ...HOME, ...over } });
      await mountHome();
      expect(q('radio-home-programs')).not.toBeNull(); // the home did render
      expect(q('radio-home-cases')).toBeNull();
    }
  );

  it("each card shows its series' cover, with the AI badge where the region labels; no image yet ⇒ the fallback, no badge", async () => {
    const withCover = [{ ...SERIES[0], cover_url: 'https://e/home.png' }, SERIES[1]];
    m.home.mockResolvedValue({ success: true, data: { ...HOME, availability: { ...HOME.availability, aigc_label: true }, case_series: withCover } });
    await mountHome();
    const groups = qa('radio-case-series-group');
    const first = Array.from(groups[0].querySelectorAll('[data-testid="radio-case-card"]'));
    expect(first.map((c) => c.querySelector('img')?.getAttribute('src'))).toEqual(['https://e/home.png', 'https://e/home.png', 'https://e/home.png']);
    for (const c of first) expect(c.querySelector('[data-testid="radio-cover-ai"]')).not.toBeNull();
    for (const c of Array.from(groups[1].querySelectorAll('[data-testid="radio-case-card"]'))) {
      expect(c.querySelector('img')).toBeNull();
      expect(c.querySelector('[data-kind="story"]')).not.toBeNull();
      expect(c.querySelector('[data-testid="radio-cover-ai"]')).toBeNull();
    }
  });

  it('a section by series, a card per case linking to its player, in the order given', async () => {
    m.home.mockResolvedValue({ success: true, data: { ...HOME, case_series: SERIES } });
    await mountHome();
    expect(q('radio-home-cases')?.querySelector('h2')?.textContent).toBe('radio.cases.section');
    const groups = qa('radio-case-series-group');
    expect(groups.map((g) => g.querySelector('h3')?.textContent)).toEqual(['At home', 'In the dorm']);
    expect(groups.map((g) => g.querySelectorAll('[data-testid="radio-case-card"]').length)).toEqual([3, 2]);
    const cards = qa('radio-case-card');
    expect(cards[0].querySelector('[data-testid="radio-case-number"]')?.textContent).toContain('radio.cases.caseNumber');
    // Every card has the story fallback cover, as the cards of the other sections have theirs.
    for (const card of cards) expect(card.querySelector('[data-kind="story"]')).not.toBeNull();
    expect(cards.map((c) => c.getAttribute('href'))).toEqual([
      '/zh/radio/case/home_01',
      '/zh/radio/case/home_02',
      '/zh/radio/case/home_03',
      '/zh/radio/case/dorm_01',
      '/zh/radio/case/dorm_02',
    ]);
    expect(cards[0].textContent).toContain('Case home_01');
    expect(cards[0].textContent).toContain('A1');
    expect(cards[0].textContent).toContain('B1');
    expect(cards[3].textContent).toContain('B2');
  });

  it('each card says where the listener is', async () => {
    m.home.mockResolvedValue({ success: true, data: { ...HOME, case_series: SERIES } });
    await mountHome();
    expect(qa('radio-case-status').map((s) => s.textContent)).toEqual([
      'radio.cases.status.new',
      'radio.cases.status.inProgress',
      'radio.cases.status.solved',
      'radio.cases.status.unsolved',
      'radio.cases.status.unsolved',
    ]);
  });

  it('sits right after the serial section and leaves the trial entry as it was', async () => {
    vi.stubEnv('NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL', 'https://static.example.cn/radio/mystery-trial/index.html');
    m.home.mockResolvedValue({ success: true, data: { ...HOME, storylines: [], continue_storylines: [], case_series: SERIES } });
    await mountHome();
    const order = Array.from(container.querySelectorAll('section[data-testid^="radio-home-"]')).map((s) => s.getAttribute('data-testid'));
    const at = order.indexOf('radio-home-cases');
    expect(order[at - 1]).toBe('radio-home-serial');
    expect(order[at + 1]).toBe('radio-home-mystery-trial');
  });

  it('caseStatus: in progress wins over an earlier ending', () => {
    expect(caseStatus({ outcome: null, in_progress: false })).toBe('new');
    expect(caseStatus({ outcome: 'solved', in_progress: true })).toBe('inProgress');
    expect(caseStatus({ outcome: 'solved', in_progress: false })).toBe('solved');
    expect(caseStatus({ outcome: 'half', in_progress: false })).toBe('unsolved');
    expect(caseStatus({ outcome: 'wrong', in_progress: false })).toBe('unsolved');
  });
});
