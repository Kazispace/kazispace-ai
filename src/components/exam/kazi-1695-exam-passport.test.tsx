/**
 * @vitest-environment jsdom
 *
 * KAZI-1695 — Exam's third tab, 「能力护照」 / "Ability passport" (kazispace-ui Exam 0.17 "Passport mode", D67).
 * The English passport moved here from Studio (❌ Former: `StudioPassport`, KAZI-1171). Same readings, read-only;
 * the user's English reports, each opening in Studio; one action, which switches Exam to Chat (practice buttons stay
 * in Chat and Level Sprint).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  profile: null as null | { display_level: number },
  status: 'empty' as string,
  abilityProps: [] as Array<{ spaceId?: string; variant?: string }>,
  assets: {
    items: [] as Array<{ asset_id: string; display_name: string; subtitle?: string | null; is_current: boolean }>,
    isLoading: false,
    error: null as string | null,
    refresh: vi.fn(),
  },
  assetParams: [] as unknown[],
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
  useLocale: () => 'en',
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssets: (params: unknown) => {
    state.assetParams.push(params);
    return state.assets;
  },
}));
vi.mock('@/lib/constants', async (orig) => ({
  ...(await orig<typeof import('@/lib/constants')>()),
  EPP_PROFILE_ENABLED: true,
}));
vi.mock('@/hooks/use-english-profile', () => ({
  useEnglishProfile: () => ({ profile: state.profile, profileStatus: state.status }),
}));
// KAZI-1755 (Exam 0.23): the panel reads the ability to decide on the empty line; here it has no score.
vi.mock('@/hooks/use-english-ability', () => ({
  useEnglishAbility: () => ({ state: { kind: 'unavailable' }, refetch: vi.fn() }),
}));
vi.mock('@/components/english/epp-passport-home', () => ({
  EppPassportHome: ({ profile }: { profile: { display_level: number } }) => (
    <div data-testid="passport-card">L{profile.display_level}</div>
  ),
}));
vi.mock('@/components/spaces/panels/english-ability-section', () => ({
  EnglishAbilitySection: (props: { spaceId?: string; variant?: string }) => {
    state.abilityProps.push(props);
    return <div data-testid="ability" />;
  },
}));

import { ExamPassportPanel } from '@/components/exam/exam-passport-panel';

let container: HTMLDivElement;
let root: Root;
const onPractise = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  state.profile = null;
  state.status = 'empty';
  state.abilityProps = [];
  state.assets = { items: [], isLoading: false, error: null, refresh: vi.fn() };
  state.assetParams = [];
  onPractise.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (authenticated = true) =>
  act(() => root.render(<ExamPassportPanel authenticated={authenticated} onPractise={onPractise} onSprint={vi.fn()} />));

describe('Exam passport mode', () => {
  it('shows the passport card and the read-only ability when the user has a passport', () => {
    state.profile = { display_level: 3 };
    state.status = 'ready';
    render();
    expect(container.querySelector('[data-testid="passport-card"]')?.textContent).toBe('L3');
    expect(container.querySelector('[data-testid="ability"]')).not.toBeNull();
    // Read-only: no space to send 「练这个」 into.
    expect(state.abilityProps.at(-1)?.spaceId).toBeUndefined();
    // Compact (Exam 0.17.3): what that variant shows is pinned in kazi-1695-ability-passport-variant.test.tsx.
    expect(state.abilityProps.at(-1)?.variant).toBe('passport');
    expect(container.textContent).not.toContain('exam.passport.empty');
  });

  it('says there is no level yet when the user has none, with the ability still shown', () => {
    render();
    expect(container.querySelector('[data-testid="passport-card"]')).toBeNull();
    expect(container.textContent).toContain('exam.passport.empty');
    expect(container.querySelector('[data-testid="ability"]')).not.toBeNull();
  });

  it('its one action switches to Chat (a button, not a link)', () => {
    render();
    const button = container.querySelector('[data-testid="exam-passport-practise"]') as HTMLButtonElement;
    expect(button.textContent).toBe('exam.passport.practise');
    expect(button.tagName).toBe('BUTTON');
    expect(container.querySelector('a')).toBeNull();
    act(() => button.click());
    expect(onPractise).toHaveBeenCalledTimes(1);
  });

  it('does not ask for the ability or the reports signed out', () => {
    render(false);
    expect(container.querySelector('[data-testid="ability"]')).toBeNull();
    expect(state.assetParams).toHaveLength(0);
  });

  it('lists the current English reports after the ability, each opening in Studio', () => {
    state.assets.items = [
      { asset_id: 'a1', display_name: 'Writing report', subtitle: 'B1', is_current: true },
      { asset_id: 'a0', display_name: 'Old version', is_current: false },
    ];
    render();
    expect(state.assetParams.at(-1)).toMatchObject({ category: 'english', includeHistory: false });
    const links = Array.from(container.querySelectorAll('[data-testid="exam-passport-report"]'));
    expect(links.map((a) => a.textContent)).toEqual(['Writing reportB1']);
    expect(links[0].getAttribute('href')).toBe('/en/clinic/hub?asset=a1');
    expect(container.querySelector('[data-testid="exam-passport-reports"] h2')?.textContent).toBe(
      'studio.objects.english'
    );
    const order = Array.from(container.querySelectorAll('[data-testid]')).map((el) => el.getAttribute('data-testid'));
    expect(order.indexOf('ability')).toBeLessThan(order.indexOf('exam-passport-reports'));
    expect(order.indexOf('exam-passport-reports')).toBeLessThan(order.indexOf('exam-passport-practise'));
  });

  it('shows no reports part when there are none; Try again when they fail', () => {
    render();
    expect(container.querySelector('[data-testid="exam-passport-reports"]')).toBeNull();
    expect(container.querySelector('[data-testid="exam-passport-reports-error"]')).toBeNull();

    state.assets = { ...state.assets, error: 'boom' };
    render();
    // The server's raw message is not shown (review R1 on #380).
    expect(container.textContent).not.toContain('boom');
    const retry = container.querySelector('[data-testid="exam-passport-reports-error"] button') as HTMLButtonElement;
    expect(retry.textContent).toBe('common.tryAgain');
    act(() => retry.click());
    expect(state.assets.refresh).toHaveBeenCalledTimes(1);
  });
});
