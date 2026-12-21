/**
 * @vitest-environment jsdom
 *
 * KAZI-1733 — on the China site the Live Room card sits at the top of Scenes (kazispace-ui D70);
 * elsewhere Scenes carries no Live card and never asks for live/home.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ home: vi.fn(), liveHome: vi.fn(), replace: vi.fn(), push: vi.fn(), toast: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: m.push }) }));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof m.toast }) => unknown) => select({ showToast: m.toast }),
}));
vi.mock('@/lib/scenario/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/scenario/api')>()),
  getScenarioHome: m.home,
}));
vi.mock('@/lib/radio/live-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/radio/live-api')>()),
  getLiveHome: m.liveHome,
}));
vi.mock('@/lib/radio/live-session', () => ({ unlockLiveAudio: vi.fn() }));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));

import { SceneList } from '@/components/scenes/scene-list';
import { resetScenesVisit } from '@/components/scenes/use-scenes-home';
import { PREVIEW_SITE_KEY } from '@/lib/china-site';

const SCENES_HOME = {
  cards: [],
  last_results: {},
  sessions_left_today: 3,
  availability: { asr: true, tts: true, llm: true },
  disclaimer_acked: true,
  open_session_id: null,
  limits: { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20 },
};
const LIVE_HOME = {
  hosts: [],
  topics: [],
  sessions_left_today: 2,
  availability: { asr: true, tts: true, llm: true },
  disclaimer_acked: true,
  open_session_id: null,
  limits: { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20 },
};

let container: HTMLDivElement;
let root: Root;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);

async function mount(url: string, locale = 'zh') {
  window.history.replaceState(null, '', url);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}><SceneList locale={locale} /></QueryClientProvider>);
  });
  await settle();
  await settle();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.sessionStorage.removeItem(PREVIEW_SITE_KEY);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  m.home.mockResolvedValue({ success: true, status: 200, data: SCENES_HOME });
  m.liveHome.mockResolvedValue({ success: true, status: 200, data: LIVE_HOME });
  resetScenesVisit();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('KAZI-1733 — Live card in Scenes', () => {
  it('China site: the Live card is shown, above the scene list', async () => {
    await mount('/zh/scenes?site=cn');
    const live = q('radio-home-live');
    expect(live).not.toBeNull();
    const list = q('scenes-empty');
    expect(list).not.toBeNull();
    expect(live!.compareDocumentPosition(list!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(m.liveHome).toHaveBeenCalled();
    expect(container.textContent).not.toContain('电台');
  });

  it('international site: no Live card, live/home never asked', async () => {
    await mount('/zh/scenes?site=intl');
    expect(q('radio-home-live')).toBeNull();
    expect(m.liveHome).not.toHaveBeenCalled();
  });

  it('China site, a locale without the Live Room: no Live card', async () => {
    await mount('/en/scenes?site=cn', 'en');
    expect(q('radio-home-live')).toBeNull();
    expect(m.liveHome).not.toHaveBeenCalled();
  });
});
