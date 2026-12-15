/**
 * @vitest-environment jsdom
 *
 * KAZI-1686 — the mystery-case trial entry on the radio home: one link to pages hosted outside the player,
 * shown only where the build names their address (`NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL`, https).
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

import { RadioHomeScreen } from '@/components/radio/radio-home';
import { mysteryTrialUrl } from '@/lib/radio/mystery-trial';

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
const URL_OK = 'https://static.example.cn/radio/mystery-trial/index.html';

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
async function mountHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RadioHomeScreen locale="zh" />
      </QueryClientProvider>,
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
  m.home.mockResolvedValue({ success: true, data: HOME });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('mysteryTrialUrl', () => {
  it('is the address only when it is an https URL', () => {
    for (const [value, want] of [
      [URL_OK, URL_OK],
      [`  ${URL_OK} `, URL_OK],
      ['', null],
      ['http://static.example.cn/index.html', null],
      ['javascript:alert(1)', null],
      ['not a url', null],
    ] as const) {
      vi.stubEnv('NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL', value);
      expect(mysteryTrialUrl()).toBe(want);
    }
  });
});

describe('the entry on the radio home', () => {
  it('is not there when the build names no address', async () => {
    vi.stubEnv('NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL', '');
    await mountHome();
    expect(q('radio-home-programs')).not.toBeNull(); // the home did render
    expect(q('radio-home-mystery-trial')).toBeNull();
  });

  it('links to the pages in a new window when it does', async () => {
    vi.stubEnv('NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL', URL_OK);
    await mountHome();
    const link = q('radio-mystery-trial-link') as HTMLAnchorElement | null;
    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBe(URL_OK);
    expect(link!.target).toBe('_blank');
    expect(link!.rel).toContain('noopener');
    expect(q('radio-home-mystery-trial')!.textContent).toContain('radio.mysteryTrial.section');
  });
});
