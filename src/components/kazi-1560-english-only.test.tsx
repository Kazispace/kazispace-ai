/**
 * @vitest-environment jsdom
 *
 * KAZI-1560: KaziSpace is the user's AI partner for learning English. Job search, CVs and mock
 * interviews are no longer offered: every visible entry point to them is gone (their pages stay
 * in the code, unreachable from the UI). This file pins the surfaces that used to lead there.
 * The side rails are pinned in `workspace/kazi-1560-side-rail.test.tsx`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore, useUIStore } from '@/lib/store';
import type { NextBestActionItem, User } from '@/types';
import type { ChatNextAction } from '@/types/chat-envelope';

const billing = vi.hoisted(() => ({
  value: {
    balance: { cvCredits: 2, interviewCredits: 1 },
    plan: null as unknown,
    isLoading: false,
  },
}));
const nba = vi.hoisted(() => ({ value: { nba: null as unknown, isLoading: false } }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/en/mine',
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => {
    const t = (key: string) => (ns ? `${ns}.${key}` : key);
    t.has = () => true;
    return t;
  },
  useMessages: () => ({}),
}));
vi.mock('@/hooks/use-billing', () => ({ useBilling: () => billing.value }));
// KAZI-1650: the plan page reads the server's plans, not a hard-coded Pro card.
vi.mock('@/hooks/use-plans', () => ({
  usePlans: () => ({
    data: {
      currency: 'CNY',
      plans: [{ plan_id: 'pro_beta', family: 'pro', kind: 'subscription', currency: 'CNY', list_price: '29.90', pay_pct: 100, price: '29.90', credits: 3000, period: 'month' }],
      providers: [],
    },
    loading: false,
    failed: false,
    reload: () => {},
  }),
  useAccountSummary: () => ({ data: null, failed: false, reload: () => {} }),
}));
vi.mock('@/hooks/use-nba-action', () => ({ useNbaAction: () => nba.value }));
vi.mock('@/components/radio/clear-radio-data-row', () => ({ ClearRadioDataRow: () => null }));
vi.mock('@/components/listening/clear-fun-listening-row', () => ({ ClearFunListeningRow: () => null }));
// KAZI-1792: the My memory row reads its own switch; pinned in kazi-1792-my-memory.test.tsx.
vi.mock('@/components/memory/my-memory-row', () => ({ MyMemoryRow: () => null }));
vi.mock('@/components/scenes/scene-records', () => ({ ClearSceneRecords: () => null }));
vi.mock('@/components/locale/locale-switcher', () => ({ LocaleSwitcher: () => null }));
vi.mock('@/lib/api-client', () => ({ getMe: () => Promise.resolve({ success: false }) }));

import MinePage from '@/app/[locale]/(workspace)/mine/page';
import SubscriptionPage from '@/app/[locale]/(workspace)/subscription/page';
import { WelcomeView } from '@/components/clinic/welcome-view';
import { MessageEnrichmentActions } from '@/components/clinic/message-enrichment-actions';
import { NbaActionCard } from '@/components/nba/nba-action-card';
import { CLINIC_STARTER_CONFIG, resolveClinicStarterConfig } from '@/lib/clinic/starter-prompts/config';
import { LISTED_AGENT_REGISTRY } from '@/lib/agents/registry';
import { englishOnlyNextActions } from '@/lib/english-only';
import { resolveMineNbaAction } from '@/lib/nba-display';
import { topLevelHref } from '@/lib/top-level-nav';

let root: Root;
let host: HTMLDivElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  billing.value = { balance: { cvCredits: 2, interviewCredits: 1 }, plan: null, isLoading: false };
  nba.value = { nba: null, isLoading: false };
  useUIStore.setState({ isTelegramMiniApp: false });
  useAuthStore.setState({
    token: 'tok',
    user: {
      id: 'u1',
      displayName: 'Ada',
      targetRole: 'Data analyst',
      englishLevel: 'intermediate',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    } as User,
    isLoggedIn: true,
    authReady: true,
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });
});

async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(node);
  });
}

function nbaItem(action_type: string, redirect_url = ''): NextBestActionItem {
  return { action_type, title: '', description: '', redirect_url };
}

describe('Me', () => {
  it('has no CV-credit, mock-interview or streak tile and no target-role row', async () => {
    await render(<MinePage params={{ locale: 'en' }} />);
    const text = host.textContent ?? '';
    expect(text).not.toContain('mine.cvCreditsLabel');
    expect(text).not.toContain('mine.mockInterviewsLabel');
    expect(text).not.toContain('mine.streakLabel');
    expect(text).not.toContain('mine.targetRoleLabel');
    expect(text).not.toContain('Data analyst');
    // English level stays.
    expect(text).toContain('profile.englishLevelLabel');
    expect(text).toContain('profile.englishLevels.intermediate');
  });

  it('renders no next-step card for a CV action', async () => {
    nba.value = { nba: { next_best_action: nbaItem('edit_cv', '/cv/documents') }, isLoading: false };
    await render(<MinePage params={{ locale: 'en' }} />);
    expect(host.textContent).not.toContain('nba.sectionTitle');
    expect(host.querySelector('a[href^="/en/cv"]')).toBeNull();
  });

  it('keeps complete_profile and points it at the profile page', async () => {
    nba.value = {
      nba: { next_best_action: nbaItem('complete_profile', '/onboarding') },
      isLoading: false,
    };
    // ❌ Former (KAZI-72): with clinic basics set, Me swapped it for edit_cv → /cv/documents.
    useAuthStore.setState({
      user: { ...useAuthStore.getState().user!, country: 'KZ', primaryLocale: 'en' },
    });
    await render(<MinePage params={{ locale: 'en' }} />);
    expect(host.textContent).toContain('nba.sectionTitle');
    const cta = Array.from(host.querySelectorAll('a')).find((a) => a.textContent === 'nba.cta');
    expect(cta?.getAttribute('href')).toBe('/en/profile');
  });
});

describe('Next-step card (NbaActionCard)', () => {
  it.each([
    ['edit_cv', ''],
    ['start_interview', ''],
    ['view_job_recommendations', ''],
    ['start_job_focused_preparation', ''],
    ['continue_highest_leverage_preparation', ''],
    ['return_via_new_job_opportunity', ''],
    ['some_new_type', '/jobs/42'],
    ['some_new_type', '/interview/sessions/new'],
    ['some_new_type', '/cv'],
  ])('renders nothing for %s %s', async (type, redirect) => {
    await render(<NbaActionCard locale="en" action={nbaItem(type, redirect)} />);
    expect(host.innerHTML).toBe('');
  });

  it('links complete_profile to /{locale}/profile', async () => {
    await render(<NbaActionCard locale="zh" action={nbaItem('complete_profile', '/onboarding')} />);
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/zh/profile');
    expect(resolveMineNbaAction(nbaItem('complete_profile', '/onboarding'))).toMatchObject({
      action_type: 'complete_profile',
      redirect_url: '/profile',
    });
  });

  it('keeps the plan actions, which no longer point at the CV page', async () => {
    // KAZI-1563: a subscriber's Pro card opens Exam, not the plan page they already have.
    await render(<NbaActionCard locale="en" action={nbaItem('use_pro_to_accelerate_results', '/billing')} />);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(topLevelHref('en', 'exam'));
  });

  it('hides complete_profile when only career fields are missing, keeps it otherwise', async () => {
    const base = useAuthStore.getState().user!;
    const withMissing = (missingMinimum: string[]) =>
      useAuthStore.setState({
        user: { ...base, profileCompletion: { minimumComplete: false, missingMinimum } } as User,
      });

    withMissing(['career_goal', 'target_role']);
    await render(<NbaActionCard locale="en" action={nbaItem('complete_profile', '/profile')} />);
    expect(host.innerHTML).toBe('');

    withMissing(['career_goal', 'primary_country']);
    await render(<NbaActionCard locale="en" action={nbaItem('complete_profile', '/profile')} />);
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/profile');
  });

  it('keeps upgrade_to_unlock_more as an upgrade card to the plan page', async () => {
    await render(<NbaActionCard locale="en" action={nbaItem('upgrade_to_unlock_more')} />);
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/subscription');
  });
});

describe('Chat welcome view', () => {
  const RETIRED = ['Job Search Expert', 'CV Builder', 'Interview Coach', 'Career Sprint'];

  it('shows no Job Search / CV Builder / Interview Coach / Career Sprint card', async () => {
    await render(
      <WelcomeView
        locale="en"
        isLoggedIn
        selectedLevel={null}
        onLevelChange={() => {}}
        onAgentSelect={() => {}}
      />
    );
    const text = host.textContent ?? '';
    for (const name of RETIRED) expect(text).not.toContain(name);
    expect(text).toContain('English Coach');
    expect(text).toContain('Your English level and passport');
    expect(LISTED_AGENT_REGISTRY.map((a) => a.agentId)).toEqual(['english_tutor']);
  });

  it('shows no job / CV next-step card there either', async () => {
    await render(
      <WelcomeView
        locale="en"
        isLoggedIn
        selectedLevel={null}
        onLevelChange={() => {}}
        onAgentSelect={() => {}}
        nbaAction={nbaItem('view_job_recommendations', '/job-recommendations')}
      />
    );
    expect(host.textContent).not.toContain('nba.sectionTitle');
  });
});

describe('Clinic starter chips', () => {
  it('are ask / grammar / speaking / writing, with English-practice examples', () => {
    const cfg = resolveClinicStarterConfig({ assertInDev: true });
    expect(cfg?.capabilities.map((c) => c.id)).toEqual(['ask', 'grammar', 'speaking', 'writing']);
    expect(CLINIC_STARTER_CONFIG.capabilities.map((c) => c.labelKey)).toEqual([
      'starter.caps.ask.label',
      'starter.caps.grammar.label',
      'starter.caps.speaking.label',
      'starter.caps.writing.label',
    ]);
    expect(cfg?.examples.map((e) => e.id)).toEqual(['quickGrammar', 'speakingPart2', 'usefulWords']);
  });
});

describe('Chat next actions', () => {
  const actions: ChatNextAction[] = [
    { type: 'job_search' },
    { type: 'edit_cv' },
    { type: 'mock_interview' },
    { type: 'open_interview' },
    { type: 'cv_builder' },
    { type: 'view_job_recommendations' },
    { type: 'open_list' },
    { type: 'complete_profile', path: '/cv/documents' },
    { type: 'strategy_select', payload: '__strategy:continue_current', label: 'Polish' },
    { type: 'english_tutor' },
  ];

  it('render only the English action', async () => {
    await render(<MessageEnrichmentActions actions={actions} locale="en" onAction={() => {}} />);
    const buttons = Array.from(host.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons).toEqual(['chat.actions.english_tutor']);
  });

  it('render nothing when every action is a job / CV / interview one', async () => {
    await render(
      <MessageEnrichmentActions
        actions={actions.filter((a) => a.type !== 'english_tutor')}
        locale="en"
        onAction={() => {}}
      />
    );
    expect(host.innerHTML).toBe('');
  });

  it('keep an open_list the server names and points somewhere else', () => {
    const list: ChatNextAction = { type: 'open_list', path: '/spaces', label: 'My spaces' };
    expect(englishOnlyNextActions([list, { type: 'upgrade_pro' }])).toEqual([list, { type: 'upgrade_pro' }]);
  });
});

describe('Subscription', () => {
  // ❌ Former: the page was a mock with a Pro tab description and four hard-coded Pro features.
  // ✅ KAZI-1650: it lists the plans the server returns. Career Sprint stays gone (KAZI-1560).
  it('has no Career Sprint tab and lists the server plans', async () => {
    await render(<SubscriptionPage params={{ locale: 'en' }} />);
    const text = host.textContent ?? '';
    expect(text).not.toContain('billing.sprintTab');
    expect(text).not.toContain('billing.sprint7dName');
    expect(text).not.toMatch(/sprint/i);
    expect(text).toContain('plans.family.pro');
    expect(text).toContain('plans.title');
  });
});
