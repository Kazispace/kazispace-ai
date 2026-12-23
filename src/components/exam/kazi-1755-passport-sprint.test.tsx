/**
 * @vitest-environment jsdom
 *
 * KAZI-1755 — Passport mode's Action row (kazispace-ui Exam 0.19): two buttons side by side, `exam.passport.practise`
 * switching Exam to Chat mode and `exam.passport.sprint` switching to Form mode (Level Sprint). Both are tab switches.
 */
import { act, useState } from 'react';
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
// The passport panel loads with next/dynamic; render the real component synchronously, with its data stubbed.
vi.mock('next/dynamic', async () => {
  const mod = await import('@/components/exam/exam-passport-panel');
  return { default: () => mod.ExamPassportPanel };
});
vi.mock('@/components/spaces/panels/english-ability-section', () => ({ EnglishAbilitySection: () => null }));
vi.mock('@/components/english/epp-passport-home', () => ({ EppPassportHome: () => null }));
vi.mock('@/hooks/use-english-ability', () => ({
  useEnglishAbility: () => ({ state: { kind: 'unavailable' }, refetch: vi.fn() }),
}));
vi.mock('@/hooks/use-english-profile', () => ({
  useEnglishProfile: () => ({ profile: null, profileStatus: 'empty' }),
}));
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssets: () => ({ items: [], isLoading: false, error: null, refresh: vi.fn() }),
}));
vi.mock('@/components/exam/exam-form-panel', () => ({
  ExamFormPanel: () => <div data-testid="form-panel-stub" />,
}));

import { WorkspaceCenterColumn } from '@/components/session-nav/session-nav-shell';
import { ExamPassportPanel } from '@/components/exam/exam-passport-panel';
import type { ExamMode } from '@/lib/exam-mode';

let container: HTMLDivElement;
let root: Root;
let seen: ExamMode[] = [];

function Harness() {
  const [mode, setMode] = useState<ExamMode>('passport');
  return (
    <WorkspaceCenterColumn
      locale="en"
      showContextHeader={false}
      showConversationListButton={false}
      sessionsByAgent={{} as never}
      contextHeaderSpaceId={null}
      onOpenMobilePanel={() => {}}
      mobilePanelLabel="menu"
      examMode={mode}
      onExamModeChange={(m) => {
        seen.push(m);
        setMode(m);
      }}
    >
      <div data-testid="chat-stub" />
    </WorkspaceCenterColumn>
  );
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  seen = [];
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

describe('Passport mode actions (Exam 0.19)', () => {
  it('two buttons side by side, practise then sprint', () => {
    const onPractise = vi.fn();
    const onSprint = vi.fn();
    act(() => root.render(<ExamPassportPanel authenticated={false} onPractise={onPractise} onSprint={onSprint} />));
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.map((b) => b.getAttribute('data-testid'))).toEqual(['exam-passport-practise', 'exam-passport-sprint']);
    expect(buttons[0].parentElement).toBe(buttons[1].parentElement);
    expect(buttons[1].textContent).toBe('exam.passport.sprint');
    act(() => buttons[1].click());
    expect(onSprint).toHaveBeenCalledTimes(1);
    expect(onPractise).not.toHaveBeenCalled();
  });

  it('sprint switches Exam to Form mode (Level Sprint)', () => {
    act(() => root.render(<Harness />));
    expect(q('exam-passport-panel')).not.toBeNull();
    act(() => q('exam-passport-sprint')!.click());
    expect(seen).toEqual(['form']);
    expect(q('exam-passport-panel')).toBeNull();
    expect(q('form-panel-stub')).not.toBeNull();
  });

  it('practise still switches Exam to Chat mode', () => {
    act(() => root.render(<Harness />));
    act(() => q('exam-passport-practise')!.click());
    expect(seen).toEqual(['chat']);
    expect(q('exam-passport-panel')).toBeNull();
  });
});
