/**
 * @vitest-environment jsdom
 *
 * KAZI-1695 — Exam's third tab, 「能力护照」 / "Ability passport" (kazispace-ui Exam 0.17 "Passport mode", D67).
 * The English passport moved here from Studio (❌ Former: `StudioPassport`, KAZI-1171). Same readings, read-only;
 * one action, which switches Exam to Chat (practice buttons stay in Chat and Level Sprint).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  profile: null as null | { display_level: number },
  status: 'empty' as string,
  abilityProps: [] as Array<{ spaceId?: string }>,
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('@/lib/constants', async (orig) => ({
  ...(await orig<typeof import('@/lib/constants')>()),
  EPP_PROFILE_ENABLED: true,
}));
vi.mock('@/hooks/use-english-profile', () => ({
  useEnglishProfile: () => ({ profile: state.profile, profileStatus: state.status }),
}));
vi.mock('@/components/english/epp-passport-home', () => ({
  EppPassportHome: ({ profile }: { profile: { display_level: number } }) => (
    <div data-testid="passport-card">L{profile.display_level}</div>
  ),
}));
vi.mock('@/components/spaces/panels/english-ability-section', () => ({
  EnglishAbilitySection: (props: { spaceId?: string }) => {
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
  onPractise.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (authenticated = true) =>
  act(() => root.render(<ExamPassportPanel authenticated={authenticated} onPractise={onPractise} />));

describe('Exam passport mode', () => {
  it('shows the passport card and the read-only ability when the user has a passport', () => {
    state.profile = { display_level: 3 };
    state.status = 'ready';
    render();
    expect(container.querySelector('[data-testid="passport-card"]')?.textContent).toBe('L3');
    expect(container.querySelector('[data-testid="ability"]')).not.toBeNull();
    // Read-only: no space to send 「练这个」 into.
    expect(state.abilityProps.at(-1)?.spaceId).toBeUndefined();
    expect(container.textContent).not.toContain('exam.passport.empty');
  });

  it('says there is no level yet when the user has none, with the ability still shown', () => {
    render();
    expect(container.querySelector('[data-testid="passport-card"]')).toBeNull();
    expect(container.textContent).toContain('exam.passport.empty');
    expect(container.querySelector('[data-testid="ability"]')).not.toBeNull();
  });

  it('its one action switches to Chat, and links nowhere', () => {
    render();
    const button = container.querySelector('[data-testid="exam-passport-practise"]') as HTMLButtonElement;
    expect(button.textContent).toBe('exam.passport.practise');
    expect(container.querySelector('a')).toBeNull();
    act(() => button.click());
    expect(onPractise).toHaveBeenCalledTimes(1);
  });

  it('does not ask for the ability signed out', () => {
    render(false);
    expect(container.querySelector('[data-testid="ability"]')).toBeNull();
  });
});
