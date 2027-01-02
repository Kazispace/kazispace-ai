/**
 * @vitest-environment jsdom
 *
 * KAZI-1841 — where the first-visit welcome sits (kazispace-ui Exam 0.33 "First visit · Welcome", "Where"): over
 * the mode switch and Exam's content, which cannot be reached while it is open; its Start opens Level Sprint on the
 * first set.
 */
import { act, useEffect, useState, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
  useLocale: () => 'en',
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/en/exam',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
// next/dynamic: load the component the loader names (each is stubbed below).
vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<ComponentType<Record<string, unknown>>>) =>
    function Dynamic(props: Record<string, unknown>) {
      const [Comp, setComp] = useState<ComponentType<Record<string, unknown>> | null>(null);
      useEffect(() => {
        void loader().then((c) => setComp(() => c));
      }, []);
      return Comp ? <Comp {...props} /> : null;
    },
}));
vi.mock('@/components/exam/start-level-card', () => ({ StartLevelCard: () => null }));
vi.mock('@/components/exam/today-practice-card', () => ({
  TodayPracticeCard: ({ onStarted }: { onStarted: (s: unknown) => void }) => (
    <button type="button" data-testid="today-stub" onClick={() => onStarted({ spaceId: 'sp_today' })} />
  ),
}));
vi.mock('@/components/exam/exam-passport-panel', () => ({ ExamPassportPanel: () => null }));
vi.mock('@/components/exam/first-visit-welcome', async () => {
  const { useUIStore } = await import('@/lib/store');
  return {
    FirstVisitWelcome: ({ onStarted }: { onStarted: (s: unknown) => void }) =>
      useUIStore((s) => s.examWelcomeOpen) ? (
        <button
          type="button"
          data-testid="welcome-start"
          onClick={() => {
            useUIStore.setState({ examWelcomeOpen: false });
            onStarted({ spaceId: 'sp_first', diagnostic: true });
          }}
        />
      ) : null,
  };
});
vi.mock('@/components/exam/exam-form-panel', () => ({
  ExamFormPanel: ({ firstSet }: { firstSet?: { spaceId: string } | null }) => (
    <div data-testid="form-panel-stub" data-first={firstSet?.spaceId ?? ''} />
  ),
}));

import { WorkspaceCenterColumn } from '@/components/session-nav/session-nav-shell';
import { useAuthStore, useUIStore } from '@/lib/store';
import type { ExamMode } from '@/lib/exam-mode';
import type { User } from '@/types';

let container: HTMLDivElement;
let root: Root;

function Harness() {
  const [mode, setMode] = useState<ExamMode>('chat');
  return (
    <WorkspaceCenterColumn
      locale="en"
      showContextHeader={false}
      sessionsByAgent={{} as never}
      contextHeaderSpaceId={null}
      examMode={mode}
      onExamModeChange={setMode}
    >
      <div data-testid="chat-stub" />
    </WorkspaceCenterColumn>
  );
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  useAuthStore.setState({ isLoggedIn: true, user: { id: 'u1' } as User });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useAuthStore.setState({ isLoggedIn: false, user: null });
  useUIStore.setState({ examWelcomeOpen: false });
});

describe('the welcome over Exam', () => {
  it('while it is open, the mode switch and the content cannot be reached', async () => {
    useUIStore.setState({ examWelcomeOpen: true });
    act(() => root.render(<Harness />));
    await flush();
    const covered = q('exam-covered') as HTMLElement & { inert: boolean };
    expect(covered.contains(container.querySelector('[role="tablist"]'))).toBe(true);
    expect(covered.contains(q('chat-stub'))).toBe(true);
    expect(covered.inert).toBe(true);
    expect(covered.getAttribute('aria-hidden')).toBe('true');
    expect(covered.contains(q('welcome-start'))).toBe(false);
  });

  it('closed ⇒ nothing is covered', async () => {
    act(() => root.render(<Harness />));
    await flush();
    const covered = q('exam-covered') as HTMLElement & { inert: boolean };
    expect(covered.inert).toBe(false);
    expect(covered.hasAttribute('aria-hidden')).toBe(false);
  });

  it('Start switches Exam to Level Sprint on the first set', async () => {
    useUIStore.setState({ examWelcomeOpen: true });
    act(() => root.render(<Harness />));
    await flush();
    await act(async () => q('welcome-start')!.click());
    await flush();
    expect(q('form-panel-stub')!.getAttribute('data-first')).toBe('sp_first');
  });

  it('handed over once: back in Level Sprint after another mode, it opens on its home page', async () => {
    useUIStore.setState({ examWelcomeOpen: true });
    act(() => root.render(<Harness />));
    await flush();
    await act(async () => q('welcome-start')!.click());
    await flush();
    await act(async () => (container.querySelector('#exam-mode-tab-chat') as HTMLElement).click());
    await flush();
    await act(async () => (container.querySelector('#exam-mode-tab-form') as HTMLElement).click());
    await flush();
    expect(q('form-panel-stub')!.getAttribute('data-first')).toBe('');
  });
});

describe("Today's practice in the shell", () => {
  it('in Chat mode: above the conversation; in Level Sprint and Passport mode: not here', async () => {
    act(() => root.render(<Harness />));
    await flush();
    const today = q('today-stub')!;
    expect(today.compareDocumentPosition(q('chat-stub')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(async () => (container.querySelector('#exam-mode-tab-form') as HTMLElement).click());
    await flush();
    expect(q('today-stub')).toBeNull();
    await act(async () => (container.querySelector('#exam-mode-tab-passport') as HTMLElement).click());
    await flush();
    expect(q('today-stub')).toBeNull();
  });

  it('Start switches Exam to Level Sprint on that set', async () => {
    act(() => root.render(<Harness />));
    await flush();
    await act(async () => q('today-stub')!.click());
    await flush();
    expect(q('form-panel-stub')!.getAttribute('data-first')).toBe('sp_today');
  });
});
