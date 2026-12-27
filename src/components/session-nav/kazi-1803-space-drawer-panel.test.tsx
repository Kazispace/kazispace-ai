/**
 * @vitest-environment jsdom
 *
 * KAZI-1803 (kazispace-ui D84, Exam 0.30 Platform notes, Web) — the real space list in Chat mode's drawer: a dialog
 * from the left over a dimmed conversation, `min(320px, 85%)` wide, closed by the dimmed area, Escape or choosing a
 * space.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const pushMock = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  usePathname: () => '/en/chat',
  useRouter: () => ({ push: pushMock, replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock('@/hooks/use-agent-session-list', () => ({
  useAgentSessionList: () => ({ sessions: [], isLoading: false }),
}));

import { SessionNavPanel } from '@/components/session-nav/session-nav-panel';
import type { SessionNavRow } from '@/lib/session-nav';

const rows = [
  { kind: 'space', id: 's1', spaceId: 's1', label: 'IELTS', templateId: 'english', href: '/en/spaces/s1' },
] as unknown as SessionNavRow[];

describe('KAZI-1803 the space list as Chat mode\'s drawer', () => {
  let root: Root;
  let host: HTMLDivElement;
  let onClose: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(async () => {
    pushMock.mockClear();
    onClose = vi.fn();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <SessionNavPanel
            locale="en"
            open
            mobileDrawer={false}
            inChatDrawer
            viewTab="agent"
            onViewTabChange={() => undefined}
            expandedAgentId={null}
            onExpandedAgentIdChange={() => undefined}
            activeHubAgentId={null}
            sessionsByAgent={new Map() as never}
            onClose={onClose}
            spacesMode
            spaceRows={rows}
            spaces={[]}
            onNewSpace={() => undefined}
          />
        </QueryClientProvider>
      );
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('is a dialog named nav.space, over the conversation, not a page column', () => {
    const wrap = host.querySelector('[data-testid="exam-space-drawer"]')!;
    expect(wrap).not.toBeNull();
    expect(wrap.className).toContain('absolute');
    const dialog = wrap.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('nav.space');
    expect(dialog.className).toContain('w-[min(320px,85%)]');
    // Not the phone sheet (md:hidden) and not the desktop column (border-r, 260px).
    expect(host.querySelector('.md\\:hidden')).toBeNull();
    expect(host.querySelector('.w-\\[260px\\]')).toBeNull();
  });

  it('takes focus when it opens', () => {
    expect(document.activeElement?.getAttribute('role')).toBe('dialog');
  });

  it('Tab and Shift+Tab stay inside the drawer (aria-modal)', () => {
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
    expect(focusable.length).toBeGreaterThan(1);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const tab = (shiftKey: boolean) =>
      act(() => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true }));
      });
    // From the dialog itself (where focus lands on open), Shift+Tab goes to the last control.
    tab(true);
    expect(document.activeElement).toBe(last);
    // From the last control, Tab wraps to the first.
    tab(false);
    expect(document.activeElement).toBe(first);
    // From the first control, Shift+Tab wraps to the last.
    tab(true);
    expect(document.activeElement).toBe(last);
  });

  it('a click on the dimmed conversation closes it', () => {
    const backdrop = host.querySelector<HTMLButtonElement>('[data-testid="exam-space-drawer"] > button')!;
    act(() => backdrop.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape closes it', () => {
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
