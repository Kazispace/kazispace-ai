/**
 * @vitest-environment jsdom
 *
 * KAZIOP-96 — after an objective practice the passport showed the pre-practice scores although
 * `GET /api/v1/english/ability` already returned the new ones. The start-level card on the Exam page reads the
 * ability into `['english-ability','none']`; the passport panel and its section read the same key, and within the
 * 30 s `staleTime` they were served that reading without asking the server. Fix (option A): opening the passport
 * always rereads, and draws nothing for the ability until that reading arrives.
 */
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getEnglishAbility = vi.hoisted(() => vi.fn());
vi.mock('@/lib/english-api', () => ({ getEnglishAbility }));
vi.mock('@/lib/api-client', () => ({ patchMe: vi.fn(), getMe: vi.fn() }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/hooks/use-english-profile', () => ({
  useEnglishProfile: () => ({ profile: null, profileStatus: 'empty' }),
}));
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssets: () => ({ items: [], isLoading: false, error: null, refresh: vi.fn() }),
}));
vi.mock('@/components/english/epp-passport-home', () => ({ EppPassportHome: () => null }));

import { ExamPassportPanel } from '@/components/exam/exam-passport-panel';
import { StartLevelCard } from '@/components/exam/start-level-card';
import { useAuthStore } from '@/lib/store';
import messages from '@/lib/i18n/en.json';
import type { User } from '@/types';
import type { EnglishAbility } from '@/types/english-ability';

const user = { id: 'u1', displayName: 'A', preferencesUpdatedAt: 'T1', createdAt: '', updatedAt: '' } as User;

/** A passport reading (Exam 0.19 display: trend without per-skill points) with these three scores. */
function reading(overall: number, grammar: number, vocabulary: number, ask = false): EnglishAbility {
  const cell = (score: number) => ({ score, confidence: 'high' as const, evidence_n: 40, evidence_weight: 31 });
  return {
    scale: 'ielts',
    scale_version: '1',
    overall: null,
    modalities: {},
    resolved_tags: [],
    weak_tags: null,
    updated_at: null,
    objective: { grammar: cell(grammar), vocabulary: cell(vocabulary) },
    passport_overall: overall,
    passport_trend: { days: 15, zone: 'UTC', points: [{ date: '2026-12-29', overall }] },
    start_level: { value: 'basic', ask },
  };
}
const OLD = reading(3.1, 2.55, 2.8);
const NEW = reading(3.6, 3.45, 3.95);
const OLD_TEXT = ['3.10', '2.55', '2.80'];

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

function draw(passport: boolean) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
          {/* On the Exam page the card stays mounted in Passport mode (`shown` false). */}
          <StartLevelCard shown={!passport} />
          {passport ? <ExamPassportPanel authenticated onPractise={vi.fn()} onSprint={vi.fn()} /> : null}
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
  );
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  getEnglishAbility.mockReset();
  useAuthStore.setState({ isLoggedIn: true, user });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useAuthStore.setState({ isLoggedIn: false, user: null });
});

describe('opening the passport right after a practice (KAZIOP-96)', () => {
  it('shows the server reading as of opening, not the one the start-level card cached before the practice', async () => {
    // Entering Exam: the start-level card reads the pre-practice ability into the shared key.
    getEnglishAbility.mockResolvedValue({ success: true, data: OLD });
    draw(false);
    await settle();
    expect(getEnglishAbility).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(['english-ability', 'none'])).toEqual(OLD);

    // A practice is graded; the server now has the new scores. The passport opens well within 30 s.
    let resolve!: (v: unknown) => void;
    getEnglishAbility.mockImplementation(() => new Promise((r) => (resolve = r)));
    draw(true);
    await settle();

    // While the reread is in flight the cached pre-practice reading is not drawn as if current.
    for (const old of OLD_TEXT) expect(q('exam-passport')!.textContent).not.toContain(old);
    expect(q('ability-overall')).toBeNull();
    expect(q('exam-passport-empty')).toBeNull();

    await act(async () => resolve({ success: true, data: NEW }));
    await settle();

    expect(q('ability-overall')!.textContent).toContain('3.60');
    expect(q('ability-score-grammar')!.textContent).toBe('3.45');
    expect(q('ability-score-vocabulary')!.textContent).toBe('3.95');
    for (const old of OLD_TEXT) expect(container.textContent).not.toContain(old);
    // The panel and its section share one request (one for the card on entering, one for opening).
    expect(getEnglishAbility).toHaveBeenCalledTimes(2);
  });

  it('every opening rereads, once', async () => {
    getEnglishAbility.mockResolvedValue({ success: true, data: OLD });
    draw(true);
    await settle();
    // Card (enabled until it learns ask=false) and both passport readers mount together: one request.
    expect(getEnglishAbility).toHaveBeenCalledTimes(1);
    expect(q('ability-score-grammar')!.textContent).toBe('2.55');

    draw(false);
    getEnglishAbility.mockResolvedValue({ success: true, data: NEW });
    draw(true);
    await settle();
    expect(getEnglishAbility).toHaveBeenCalledTimes(2);
    expect(q('ability-score-grammar')!.textContent).toBe('3.45');
  });
});

describe('the start-level card is unchanged', () => {
  it('within 30 s it reuses the cached reading and asks the server nothing', async () => {
    client.setQueryData(['english-ability', 'none'], reading(3.1, 2.55, 2.8, true));
    draw(false);
    await settle();
    expect(getEnglishAbility).not.toHaveBeenCalled();
    expect(q('start-level-card')).not.toBeNull();
  });
});
