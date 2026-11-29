/**
 * @vitest-environment jsdom
 *
 * KAZI-1513 — radio cover images (kazispace-ui Personal radio 0.36: Look · Covers, AI label · Covers, Data). Owen,
 * 2026-11-28 (KAZI-1513 comment 16600): "Backend, after sync (Recommended)", "Tongyi Wanxiang, both
 * (Recommended)", "Hidden + small badge (Recommended)". The badge's look, sizes and screen-reader text are the
 * agent's proposal, merged in kazispace-ui #111.
 *
 * Pinned here: each row's `cover_url` is the image; `null` or a failed load ⇒ the gradient by kind (never a broken
 * image); where `availability.aigc_label` is true an image cover carries the "AI" badge (16px from 64px covers,
 * 12px below) and its text is read after the title, while the fallback has none; the serial story's page shows its
 * cover, and its badge follows the audio label's rule (a radio home that did not answer labels anyway).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  home: vi.fn(),
  facets: vi.fn(),
  line: vi.fn(),
  start: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  toast: vi.fn(),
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
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof m.toast }) => unknown) => select({ showToast: m.toast }),
}));
vi.mock('@/lib/radio/live-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/live-api')>()),
  getLiveHome: () => Promise.resolve({ success: false, status: 404, error: 'Not Found' }),
}));
vi.mock('@/lib/radio/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/api')>()),
  getRadioHome: m.home,
  getRadioFacets: m.facets,
  startRadioStory: m.start,
}));
vi.mock('@/lib/radio/serial-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/serial-api')>()),
  getRadioStoryline: m.line,
}));

import { RadioCover, resetRadioCoverFailures } from '@/components/radio/radio-cover';
import { RadioHomeScreen } from '@/components/radio/radio-home';
import { SerialStorylineScreen } from '@/components/radio/serial-storyline';
import { storyOfRadioSave } from '@/lib/radio/save-story';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const IMG = (id: string) => `https://store.test/shared/us-west/radio/covers/${id}.png?sig=x`;
const SAVE = { save_id: 'sv1', story_id: 's1', title: 'Old story', status: 'active' as const, current_node_id: 'n3', save_version: 2, updated_at: '2026-11-03T12:00:00Z', choices_made: 1, cover_url: IMG('story/s1') };
const LINE = {
  storyline_id: 'ln1',
  title: 'Letters from London',
  synopsis: 'A student and an old letter.',
  tags: [],
  episodes: 12,
  seasons: [1],
  progress: null,
  cover_url: IMG('storyline/ln1'),
};
const HOME = {
  continue_listening: [] as (typeof SAVE)[],
  stories: [
    { story_id: 's1', slug: 'hotel', title: 'The Hotel Note', synopsis: 'A note', tags: [], base_cefr: 'B1', recommended: true, cover_url: IMG('story/s1') },
    { story_id: 's2', slug: 'train', title: 'The Night Train', synopsis: 'A train', tags: [], base_cefr: 'B1', recommended: false, cover_url: null },
  ],
  programs: [{ program_id: 'sotd_1', kind: 'column', series: 'Sentence of the Day', title: 'Cup of tea', tags: [], cover_url: IMG('program/series_SotD') }],
  storylines: [LINE],
  continue_storylines: [],
  profile: { band: 'B1', en_ratio: 0.4, voice_id: 'en_gb_f1', source: 'override' },
  prefs: { band_override: 'B1' },
  availability: { tts: true, asr: true, new_render: true, aigc_label: true },
  voices: ['en_us_f1'],
  voice_samples: [],
};

let container: HTMLDivElement;
let root: Root;
const q = (id: string, from: ParentNode = container) => from.querySelector(`[data-testid="${id}"]`);

async function mount(el: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{el}</QueryClientProvider>);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const card = (testId: string, i = 0) => container.querySelectorAll(`[data-testid="${testId}"]`)[i] as HTMLElement;
const coverIn = (el: Element) => q('radio-cover', el) as HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('Audio', class { play() { return Promise.resolve(); } pause() {} });
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  resetRadioCoverFailures();
  m.facets.mockResolvedValue({ success: false, status: 503, error: 'x' });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('the cover', () => {
  it('shows the image; null ⇒ the gradient by kind', async () => {
    await act(async () => root.render(<><RadioCover kind="story" src={IMG('a')} /><RadioCover kind="program" src={null} /></>));
    const [img, none] = Array.from(container.querySelectorAll('[data-testid="radio-cover"]')) as HTMLElement[];
    expect(img.querySelector('img')?.getAttribute('src')).toBe(IMG('a'));
    expect(img.querySelector('img')?.getAttribute('alt')).toBe(''); // decoration: the title names the item
    expect(img.getAttribute('aria-hidden')).toBe('true');
    expect(none.querySelector('img')).toBeNull();
    expect(none.className).toContain('from-radio-accent-end');
  });

  it('a failed load falls back to the gradient (the 15-minute link expired): never a broken image, no badge', async () => {
    await act(async () => root.render(<RadioCover kind="serial" src={IMG('a')} aiBadge aiBadgeLabel="AI image" />));
    expect(q('radio-cover-ai')).not.toBeNull();
    await act(async () => {
      container.querySelector('img')!.dispatchEvent(new Event('error'));
    });
    expect(container.querySelector('img')).toBeNull();
    expect(coverIn(container).className).toContain('from-radio-now');
    expect(q('radio-cover-ai')).toBeNull();
    expect(q('radio-cover-ai-label')).toBeNull();
    // a new link (a refreshed home) is tried again
    await act(async () => root.render(<RadioCover kind="serial" src={IMG('b')} aiBadge aiBadgeLabel="AI image" />));
    expect(container.querySelector('img')?.getAttribute('src')).toBe(IMG('b'));
  });

  it('the badge: only on an image cover where the region labels; 16px from 64px covers, 12px below', async () => {
    await act(async () =>
      root.render(
        <>
          <RadioCover kind="story" size={64} src={IMG('a')} aiBadge aiBadgeLabel="L" />
          <RadioCover kind="story" size={44} src={IMG('b')} aiBadge aiBadgeLabel="L" />
          <RadioCover kind="story" size={64} src={null} aiBadge aiBadgeLabel="L" />
          <RadioCover kind="story" size={64} src={IMG('c')} aiBadge={false} aiBadgeLabel="L" />
        </>,
      ),
    );
    const badges = Array.from(container.querySelectorAll('[data-testid="radio-cover-ai"]')) as HTMLElement[];
    expect(badges).toHaveLength(2);
    expect(badges[0].textContent).toBe('AI');
    expect(badges[0].className).toContain('h-4');
    expect(badges[1].className).toContain('h-3');
    expect(badges[0].className).toContain('text-radio-on-accent');
    expect(badges[0].className).toContain('bg-radio-bg-bottom/80');
    // the badge is drawn over the image, inside the hidden picture; its text is read once, outside it
    expect(badges[0].closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="radio-cover-ai-label"]')).toHaveLength(2);
  });
});

describe('the radio home', () => {
  it("every row shows its own cover_url; a story without one has the fallback", async () => {
    m.home.mockResolvedValue({ success: true, data: { ...HOME, continue_listening: [SAVE, { ...SAVE, save_id: 'sv0', updated_at: '2026-11-01T00:00:00Z' }] } });
    await mount(<RadioHomeScreen locale="zh" />);
    expect(coverIn(card('radio-story', 0)).querySelector('img')?.getAttribute('src')).toBe(IMG('story/s1'));
    expect(coverIn(card('radio-story', 1)).querySelector('img')).toBeNull();
    expect(coverIn(card('radio-program')).querySelector('img')?.getAttribute('src')).toBe(IMG('program/series_SotD'));
    expect(coverIn(card('radio-storyline')).querySelector('img')?.getAttribute('src')).toBe(IMG('storyline/ln1'));
    expect(coverIn(card('radio-resume-bar')).querySelector('img')?.getAttribute('src')).toBe(IMG('story/s1'));
    expect(coverIn(card('radio-continue-card')).querySelector('img')?.getAttribute('src')).toBe(IMG('story/s1'));
  });

  it('aigc_label true: the badge on image covers, read after the title; the fallback has none', async () => {
    m.home.mockResolvedValue({ success: true, data: HOME });
    await mount(<RadioHomeScreen locale="zh" />);
    const story = card('radio-story', 0);
    expect(q('radio-cover-ai', story)).not.toBeNull();
    expect(q('radio-cover-ai', card('radio-story', 1))).toBeNull();
    // #322 R1 ①: on a story card the badge's text comes right after the title, before the summary and the buttons
    const title = story.querySelector('h3')!;
    expect(title.textContent).toBe('The Hotel Note');
    expect((title.nextElementSibling as HTMLElement).getAttribute('data-testid')).toBe('radio-cover-ai-label');
    expect(story.querySelectorAll('[data-testid="radio-cover-ai-label"]')).toHaveLength(1); // once per card
    expect((q('radio-cover', story)!.parentElement as HTMLElement).className).toContain('order-first');
    // a programme card is a link: the badge text is part of its name
    expect(card('radio-program').textContent).toContain('radio.player.aigcCover');
  });

  it('aigc_label false (or absent): no badge anywhere', async () => {
    m.home.mockResolvedValue({ success: true, data: { ...HOME, availability: { ...HOME.availability, aigc_label: false } } });
    await mount(<RadioHomeScreen locale="zh" />);
    expect(container.querySelector('[data-testid="radio-cover-ai"]')).toBeNull();
    expect(container.querySelector('[data-testid="radio-cover-ai-label"]')).toBeNull();
    expect(coverIn(card('radio-story', 0)).querySelector('img')).not.toBeNull(); // the image still shows
  });
});

it('a failed load also drops the note placed apart from its picture (one shared record per link)', async () => {
  m.home.mockResolvedValue({ success: true, data: HOME });
  await mount(<RadioHomeScreen locale="zh" />);
  const story = card('radio-story', 0);
  expect(q('radio-cover-ai-label', story)).not.toBeNull();
  await act(async () => {
    q('radio-cover', story)!.querySelector('img')!.dispatchEvent(new Event('error'));
  });
  expect(q('radio-cover-ai-label', story)).toBeNull();
  expect(q('radio-cover-ai', story)).toBeNull();
  expect(coverIn(story).className).toContain('from-radio-accent-start');
});

it("#322 R1 ②: starting a story from its card records which story the save is, for the player's cover", async () => {
  m.home.mockResolvedValue({ success: true, data: HOME });
  m.start.mockResolvedValue({ success: true, data: { save_id: 'new-save', profile: HOME.profile, ai_calls_used: 0 } });
  await mount(<RadioHomeScreen locale="zh" />);
  expect(storyOfRadioSave('new-save')).toBeNull();
  await act(async () => {
    (q('radio-story-start', card('radio-story', 0)) as HTMLButtonElement).click();
  });
  expect(m.push).toHaveBeenCalledWith('/zh/radio/story/new-save');
  expect(storyOfRadioSave('new-save')).toBe('s1');
});

describe("a serial story's page", () => {
  const PAGE = { ...LINE, episode_list: [{ program_id: 'ep1', season: 1, episode: 1, title: 'One', band: 'B1', duration_ms: 60000 }] };

  it('shows its cover beside the title, with the badge where the region labels', async () => {
    m.home.mockResolvedValue({ success: true, data: HOME });
    m.line.mockResolvedValue({ success: true, data: PAGE });
    await mount(<SerialStorylineScreen locale="zh" storylineId="ln1" />);
    expect(coverIn(container).querySelector('img')?.getAttribute('src')).toBe(IMG('storyline/ln1'));
    expect(q('radio-cover-ai')).not.toBeNull();
    expect(q('radio-now-playing')).toBeNull(); // not a playing screen
  });

  it('the radio home did not answer: the badge anyway (the audio label\'s rule); null cover ⇒ fallback', async () => {
    m.home.mockRejectedValue(new Error('network'));
    m.line.mockResolvedValue({ success: true, data: PAGE });
    await mount(<SerialStorylineScreen locale="zh" storylineId="ln1" />);
    expect(q('radio-cover-ai')).not.toBeNull();
    m.line.mockResolvedValue({ success: true, data: { ...PAGE, cover_url: null } });
    act(() => root.unmount());
    root = createRoot(container);
    await mount(<SerialStorylineScreen locale="zh" storylineId="ln1" />);
    expect(coverIn(container).querySelector('img')).toBeNull();
    expect(coverIn(container).className).toContain('from-radio-now');
  });
});

it('the copy is in both locales the radio ships in', () => {
  expect((en as { radio: { player: Record<string, string> } }).radio.player.aigcCover).toBe('This image is AI-generated.');
  expect((zh as { radio: { player: Record<string, string> } }).radio.player.aigcCover).toBe('本图片由人工智能生成');
});
