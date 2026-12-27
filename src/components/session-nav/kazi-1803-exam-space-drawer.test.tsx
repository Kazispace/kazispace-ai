/**
 * @vitest-environment jsdom
 *
 * KAZI-1803 (kazispace-ui D84, Exam 0.30 Platform notes, Web) — the shell: in Exam's Chat mode the space list is a
 * drawer opened from a floating menu button inside the Chat tab panel, on desktop and on a phone. Nothing opens it on
 * the way in, the rail has no space-list button, and leaving Chat mode closes it.
 * ❌ Former (KAZI-1600, D61): this file tested the desktop column that collapsed on an outside click or Tab.
 * The mocks are the ones of kazi-578-nav-first-paint-mount.test.tsx.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SESSION_NAV_STORAGE_KEY } from '@/lib/session-nav';
import { useUIStore } from '@/lib/store';

const pathnameRef = vi.hoisted(() => ({ value: '/en/chat' }));
// KAZI-1550: the Telegram Mini App branch (no shell chrome) is driven by this.
const tmaRef = vi.hoisted(() => ({ value: false }));

const panelLoad = vi.hoisted(() => {
  let resolveMod: ((value: { SessionNavPanel: unknown }) => void) | null = null;
  let promise = new Promise<{ SessionNavPanel: unknown }>((resolve) => {
    resolveMod = resolve;
  });
  const load = vi.fn(() => promise);
  return {
    load,
    reset() {
      load.mockClear();
      promise = new Promise<{ SessionNavPanel: unknown }>((resolve) => {
        resolveMod = resolve;
      });
    },
    resolve() {
      resolveMod?.({
        SessionNavPanel: ({
          open,
          mobileDrawer,
          onClose,
        }: {
          open: boolean;
          mobileDrawer: boolean;
          onClose: () => void;
        }) => (
          <aside
            data-testid="session-nav-panel"
            data-open={open ? '1' : '0'}
            data-mobile={mobileDrawer ? '1' : '0'}
            className={open || mobileDrawer ? 'w-[260px]' : 'w-0'}
          >
            {/* The list's own collapse button (SessionNavPanel's header), wired to onClose as in the real panel. */}
            <button type="button" data-testid="list-collapse" onClick={onClose} />
          </aside>
        ),
      });
      return promise;
    },
  };
});

const fileLoad = vi.hoisted(() => vi.fn(async () => ({ SessionFileLibraryPanel: () => null })));
const searchLoad = vi.hoisted(() => vi.fn(async () => ({ SessionGlobalSearchPanel: () => null })));
const pickerLoad = vi.hoisted(() => vi.fn(async () => ({ SpaceTemplatePicker: () => null })));

vi.mock('@/components/exam/exam-form-panel', () => ({
  ExamFormPanel: () => <div data-testid="exam-form-panel-stub" />,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => pathnameRef.value,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/lib/telegram', () => ({
  isTelegramWebApp: () => tmaRef.value,
}));

vi.mock('@/lib/session-nav/load-session-nav-panels', () => ({
  loadSessionNavPanel: () => panelLoad.load(),
  loadSessionFileLibraryPanel: () => fileLoad(),
  loadSessionGlobalSearchPanel: () => searchLoad(),
  loadSpaceTemplatePicker: () => pickerLoad(),
}));

vi.mock('@/hooks/use-active-agent-sessions', () => ({
  ActiveAgentSessionsProvider: ({ children }: { children: unknown }) => children,
  useActiveAgentSessions: () => ({
    sessionsByAgent: {},
    isLoading: false,
    error: null,
    refresh: async () => undefined,
  }),
}));

vi.mock('@/hooks/use-spaces', () => ({
  useSpaces: () => ({
    spaces: [],
    isLoading: false,
    error: null,
    refresh: async () => undefined,
  }),
}));

vi.mock('@/hooks/use-agent-session-actions', () => ({
  useAgentSessionActions: () => ({
    requestNewSession: async () => ({ ok: true }),
    confirmAbandonAndNew: async () => ({ ok: true }),
    cancelConfirmAbandon: () => undefined,
    exitSession: async () => ({ success: true }),
    confirmAgentId: null,
    isBusy: false,
  }),
}));

vi.mock('@/hooks/use-space-lifecycle', () => ({
  useSpaceLifecycle: () => ({
    run: async () => ({ ok: true }),
    pendingSpaceId: null,
  }),
}));

vi.mock('@/components/session-nav/session-icon-rail', () => ({
  SessionIconRail: ({
    onToggleAgentsPanel,
    onOpenMobileDrawer,
    spaceListAvailable,
  }: {
    onToggleAgentsPanel: () => void;
    onOpenMobileDrawer: () => void;
    spaceListAvailable?: boolean;
  }) => (
    <div data-testid="icon-rail" data-space-list={spaceListAvailable ? '1' : '0'}>
      <button type="button" data-testid="toggle-agents" onClick={onToggleAgentsPanel} />
      <button type="button" data-testid="open-mobile" onClick={onOpenMobileDrawer} />
    </div>
  ),
}));

vi.mock('@/components/session-nav/session-context-header', () => ({
  SessionContextHeader: (props: { onOpenMobilePanel?: () => void; mobilePanelLabel?: string; fixedTitle?: string | null }) => (
    <div data-testid="context-header" data-fixed-title={props.fixedTitle ?? ''}>
      {props.onOpenMobilePanel ? (
        <button type="button" aria-label={props.mobilePanelLabel} onClick={props.onOpenMobilePanel} />
      ) : null}
    </div>
  ),
}));

vi.mock('@/components/session-nav/confirm-abandon-session-dialog', () => ({
  ConfirmAbandonSessionDialog: () => null,
}));


import { SessionNavShell } from '@/components/session-nav/session-nav-shell';

function installViewport(desktop: boolean) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: desktop ? 1280 : 390 });
  window.matchMedia = ((query: string) => ({
    matches: desktop && query.includes('768'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

describe('KAZI-1803 Exam Chat mode: the space list is a drawer from a floating menu button (D84)', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    localStorage.clear();
    pathnameRef.value = '/en/chat';
    panelLoad.reset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root?.unmount());
    tmaRef.value = false;
    useUIStore.getState().setTelegramMiniApp(false);
    host?.remove();
    root = null;
    host = null;
    localStorage.clear();
  });

  const q = (id: string) => host!.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const shown = () => q('session-nav-panel') !== null || q('session-nav-panel-slot') !== null;

  async function renderChat(desktop: boolean, path = '/en/chat') {
    installViewport(desktop);
    pathnameRef.value = path;
    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <div data-testid="main-col">
            <textarea data-testid="composer" />
          </div>
        </SessionNavShell>
      );
    });
  }
  async function openDrawer() {
    await act(async () => {
      q('exam-space-menu-button')!.click();
    });
    await act(async () => {
      await panelLoad.resolve();
    });
  }

  for (const desktop of [true, false]) {
    const where = desktop ? 'desktop' : 'phone';

    it(`${where}: entering Exam shows the button, not the list; the rail has no space-list button`, async () => {
      // Even with the list stored open from before (D61's column), nothing opens on the way in.
      localStorage.setItem(SESSION_NAV_STORAGE_KEY, 'true');
      await renderChat(desktop);
      expect(shown()).toBe(false);
      expect(q('exam-space-menu-button')).not.toBeNull();
      expect(q('icon-rail')!.getAttribute('data-space-list')).toBe('0');
    });

    it(`${where}: the button opens the drawer in the Chat tab panel; closing returns focus to the button`, async () => {
      await renderChat(desktop);
      await openDrawer();
      const panel = q('session-nav-panel');
      expect(panel).not.toBeNull();
      expect(panel!.closest('[role="tabpanel"]')?.id).toBe('exam-mode-panel-chat');
      // The list's own close (backdrop, Escape, a chosen row and its X all call onClose in the real panel).
      await act(async () => {
        q('list-collapse')!.click();
      });
      expect(shown()).toBe(false);
      expect(document.activeElement).toBe(q('exam-space-menu-button'));
    });
  }

  it("also on a space's own page (/spaces/<id>)", async () => {
    await renderChat(true, '/en/spaces/s1');
    expect(shown()).toBe(false);
    await openDrawer();
    expect(shown()).toBe(true);
  });

  it('leaving Chat mode closes the drawer and hides the button; coming back shows the button only', async () => {
    await renderChat(true);
    await openDrawer();
    await act(async () => {
      q('exam-mode-form')!.click();
    });
    expect(shown()).toBe(false);
    expect(q('exam-space-menu-button')).toBeNull();
    await act(async () => {
      q('exam-mode-chat')!.click();
    });
    expect(shown()).toBe(false);
    expect(q('exam-space-menu-button')).not.toBeNull();
  });

  it('a click in the conversation does not open or close anything by itself', async () => {
    await renderChat(true);
    await act(async () => {
      q('composer')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(shown()).toBe(false);
  });
});
