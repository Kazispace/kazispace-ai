/**
 * @vitest-environment jsdom
 *
 * KAZI-1600 (kazispace-ui Navigation 3.2.4, D61) — the shell: in Exam's Chat mode on desktop the space list opens
 * beside the conversation, and a click in the conversation (or Tab out of the list) collapses it. Before this, Chat
 * mode pinned the list: `(panelOpen || pinNavPanel)` kept it on screen whatever `panelOpen` said, so nothing could
 * hide it there. The mocks are the ones of kazi-578-nav-first-paint-mount.test.tsx.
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
  }: {
    onToggleAgentsPanel: () => void;
    onOpenMobileDrawer: () => void;
  }) => (
    <div data-testid="icon-rail" data-space-list-keep="">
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

describe('KAZI-1600 the space list collapses when the user clicks outside it', () => {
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
  const pointerDown = (el: Element) =>
    act(() => {
      el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
  // A whole click: the list collapses on the click, not on the press (#357 review R1).
  const clickAt = (el: Element) => {
    pointerDown(el);
    act(() => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  };

  async function renderChat(path = '/en/chat') {
    installViewport(true);
    pathnameRef.value = path;
    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">
            <textarea data-testid="composer" />
          </main>
        </SessionNavShell>
      );
    });
    await act(async () => {
      await panelLoad.resolve();
    });
  }

  it('entering Exam opens it beside the conversation (D38)', async () => {
    await renderChat();
    expect(shown()).toBe(true);
  });

  it('a click in the conversation collapses it, and it stays collapsed', async () => {
    await renderChat();
    pointerDown(q('composer')!);
    expect(shown()).toBe(true); // not on the press: the layout must not move under the pointer before the click
    act(() => {
      q('composer')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(shown()).toBe(false);
    expect(localStorage.getItem(SESSION_NAV_STORAGE_KEY)).toBe('false');
  });

  it('also on a space\'s own page (/spaces/<id>), which was pinned too', async () => {
    await renderChat('/en/spaces/sp_abc123');
    expect(shown()).toBe(true);
    clickAt(q('main-col')!);
    expect(shown()).toBe(false);
  });

  it('a click inside the list or on the rail does not collapse it', async () => {
    await renderChat();
    clickAt(q('session-nav-panel')!);
    clickAt(q('icon-rail')!);
    expect(shown()).toBe(true);
  });

  it('the list\'s own collapse button collapses it (it did nothing in Chat mode before)', async () => {
    await renderChat();
    await act(async () => {
      q('list-collapse')!.click();
    });
    expect(shown()).toBe(false);
    expect(localStorage.getItem(SESSION_NAV_STORAGE_KEY)).toBe('false');
  });

  it('the rail button opens it again after it collapsed', async () => {
    await renderChat();
    clickAt(q('composer')!);
    expect(shown()).toBe(false);
    await act(async () => {
      q('toggle-agents')!.click();
    });
    expect(shown()).toBe(true);
  });
});
