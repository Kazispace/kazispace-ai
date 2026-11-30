/**
 * @vitest-environment jsdom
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
        }: {
          open: boolean;
          mobileDrawer: boolean;
        }) => (
          <aside
            data-testid="session-nav-panel"
            data-open={open ? '1' : '0'}
            data-mobile={mobileDrawer ? '1' : '0'}
            className={open || mobileDrawer ? 'w-[260px]' : 'w-0'}
          />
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
    <div data-testid="icon-rail">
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

function installViewport(opts: { desktop: boolean; innerWidth: number }) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: opts.innerWidth,
  });
  window.matchMedia = ((query: string) => {
    const matches = opts.desktop && query.includes('768');
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
}

function reservedColumns(host: HTMLElement) {
  return host.querySelectorAll(
    '[data-testid="session-nav-panel-slot"], [data-testid="session-nav-panel"]'
  );
}

describe('KAZI-578 SessionNav first-paint mount timing', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    localStorage.clear();
    pathnameRef.value = '/en/chat';
    panelLoad.reset();
    fileLoad.mockClear();
    searchLoad.mockClear();
    pickerLoad.mockClear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    tmaRef.value = false;
    useUIStore.getState().setTelegramMiniApp(false);
    host?.remove();
    root = null;
    host = null;
    localStorage.clear();
  });

  it('does not load the side-list chunk on first paint when panelMode is agents', async () => {
    // Width says "would prefer open", but desktop media is still false (SSR snapshot).
    installViewport({ desktop: false, innerWidth: 1024 });

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">chat</main>
        </SessionNavShell>
      );
    });

    expect(panelLoad.load).not.toHaveBeenCalled();
    expect(fileLoad).not.toHaveBeenCalled();
    expect(searchLoad).not.toHaveBeenCalled();
    expect(pickerLoad).not.toHaveBeenCalled();
    expect(reservedColumns(host!).length).toBe(0);
    expect(host!.querySelector('[data-testid="main-col"]')).not.toBeNull();
    expect(host!.querySelector('[data-testid="icon-rail"]')).not.toBeNull();
  });

  it('does not reserve 260px after hydrate when stored panel is closed', async () => {
    localStorage.setItem(SESSION_NAV_STORAGE_KEY, 'false');
    pathnameRef.value = '/en/mine';
    installViewport({ desktop: true, innerWidth: 1280 });

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">mine</main>
        </SessionNavShell>
      );
    });

    expect(panelLoad.load).not.toHaveBeenCalled();
    expect(reservedColumns(host!).length).toBe(0);
  });

  it('desktop pinned/open reserves exactly one 260px column and loads the list once', async () => {
    installViewport({ desktop: true, innerWidth: 1280 });
    pathnameRef.value = '/en/chat';

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">chat</main>
        </SessionNavShell>
      );
    });

    expect(panelLoad.load).toHaveBeenCalledTimes(1);
    expect(reservedColumns(host!).length).toBe(1);
    expect(host!.querySelector('[data-testid="session-nav-panel-slot"]')).not.toBeNull();

    await act(async () => {
      await panelLoad.resolve();
    });

    expect(reservedColumns(host!).length).toBe(1);
    expect(host!.querySelector('[data-testid="session-nav-panel-slot"]')).toBeNull();
    const panel = host!.querySelector('[data-testid="session-nav-panel"]');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('data-open')).toBe('1');
  });

  it('mobile drawer closed does not load the list; opening it does', async () => {
    installViewport({ desktop: false, innerWidth: 375 });
    pathnameRef.value = '/en/chat';

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">chat</main>
        </SessionNavShell>
      );
    });

    expect(panelLoad.load).not.toHaveBeenCalled();
    expect(reservedColumns(host!).length).toBe(0);

    await act(async () => {
      const open =
        host!.querySelector<HTMLButtonElement>('[data-testid="open-mobile"]') ??
        host!.querySelector<HTMLButtonElement>('[aria-label="openPanel"]');
      expect(open).not.toBeNull();
      open!.click();
    });

    await act(async () => {
      await panelLoad.resolve();
    });

    expect(reservedColumns(host!).length).toBe(1);
    const panel = host!.querySelector('[data-testid="session-nav-panel"]');
    const slot = host!.querySelector('[data-testid="session-nav-panel-slot"]');
    expect(Boolean(panel) || Boolean(slot)).toBe(true);
    if (panel) {
      expect(panel.getAttribute('data-mobile')).toBe('1');
    }
  });

  it('on Chat the menu button sits inside the context header: one bar, not two (D24)', async () => {
    installViewport({ desktop: false, innerWidth: 375 });
    pathnameRef.value = '/en/chat';

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">chat</main>
        </SessionNavShell>
      );
    });

    const header = host!.querySelector('[data-testid="context-header"]');
    expect(header).not.toBeNull();
    const menus = host!.querySelectorAll('[aria-label="openPanel"]');
    expect(menus.length).toBe(1);
    expect(header!.contains(menus[0])).toBe(true);
  });

  // KAZI-1485 (Owen 2026-11-26, kazispace-ui D38, Exam 0.2): Exam's Chat / Form switch covers
  // every conversation in Exam, under the header. Chat is the spaces (the list stays); Form
  // replaces the conversation and the list while it shows, both staying mounted.
  it('on an Exam conversation the switch sits under the header; Form hides the conversation and the list', async () => {
    installViewport({ desktop: true, innerWidth: 1280 });
    pathnameRef.value = '/en/chat';

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">chat</main>
        </SessionNavShell>
      );
    });

    const header = host!.querySelector('[data-testid="context-header"]')!;
    const tabsEl = host!.querySelector('[data-testid="exam-mode-switch"]')!;
    expect(tabsEl).not.toBeNull();
    expect(header.compareDocumentPosition(tabsEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reservedColumns(host!).length).toBe(1); // the space list, pinned in Chat mode
    // KAZI-1510: Chat mode keeps the open chat's name (no fixed title).
    expect(header.getAttribute('data-fixed-title')).toBe('');

    await act(async () => {
      host!.querySelector<HTMLButtonElement>('[data-testid="exam-mode-form"]')!.click();
    });
    // KAZI-1510 (Owen: "标题可以固定"): Form mode's header shows the Form tab's name.
    expect(host!.querySelector('[data-testid="context-header"]')?.getAttribute('data-fixed-title')).toBe('form');
    // KAZI-1493: Form mode renders the Form page (its own tests: kazi-1493-exam-form-panel.test.tsx).
    expect(host!.querySelector('[data-testid="exam-form-panel"] [data-testid="exam-form-panel-stub"]')).not.toBeNull();
    expect(host!.querySelector('[data-testid="main-col"]')?.closest('[role="tabpanel"]')?.hasAttribute('hidden')).toBe(true);
    expect(reservedColumns(host!).length).toBe(0);

    await act(async () => {
      host!.querySelector<HTMLButtonElement>('[data-testid="exam-mode-chat"]')!.click();
    });
    expect(host!.querySelector('[data-testid="exam-form-panel"]')).toBeNull();
    expect(host!.querySelector('[data-testid="context-header"]')?.getAttribute('data-fixed-title')).toBe('');
    expect(reservedColumns(host!).length).toBe(1);
  });

  it.each(['/en/interview/growth', '/en/interview/readiness', '/en/interview/profile'])(
    'a report page (%s) is a sub-screen: no switch (#314 review)',
    async (path) => {
      installViewport({ desktop: true, innerWidth: 1280 });
      pathnameRef.value = path;
      await act(async () => {
        root!.render(
          <SessionNavShell locale="en">
            <main data-testid="main-col">report</main>
          </SessionNavShell>
        );
      });
      expect(host!.querySelector('[data-testid="exam-mode-switch"]')).toBeNull();
    }
  );

  it('there is no switch outside Exam', async () => {
    installViewport({ desktop: true, innerWidth: 1280 });
    pathnameRef.value = '/en/mine';

    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <main data-testid="main-col">mine</main>
        </SessionNavShell>
      );
    });
    expect(host!.querySelector('[data-testid="exam-mode-switch"]')).toBeNull();
  });
  // KAZI-1550: one main landmark per page, owned by the shell; it never carries another role and is never hidden.
  const mainLandmarks = (el: ParentNode) =>
    Array.from(el.querySelectorAll('main, [role="main"]')).filter((m) => !m.hasAttribute('role') || m.getAttribute('role') === 'main');

  it('KAZI-1550: a page in the shell has exactly one main landmark, the shell\'s', async () => {
    installViewport({ desktop: true, innerWidth: 1280 });
    pathnameRef.value = '/en/mine';
    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <div data-testid="page">mine</div>
        </SessionNavShell>
      );
    });
    const mains = mainLandmarks(host!);
    expect(mains).toHaveLength(1);
    expect(mains[0].contains(host!.querySelector('[data-testid="page"]'))).toBe(true);
    expect(host!.querySelectorAll('main')).toHaveLength(1);
  });

  it('KAZI-1550: Exam keeps one main landmark in Chat and in Form; the tab panels keep their ids, roles and labels', async () => {
    installViewport({ desktop: true, innerWidth: 1280 });
    pathnameRef.value = '/en/chat';
    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <div data-testid="main-col">chat</div>
        </SessionNavShell>
      );
    });
    expect(host!.querySelector('[data-testid="exam-mode-switch"]')).not.toBeNull();
    let mains = mainLandmarks(host!);
    expect(mains).toHaveLength(1);
    expect(mains[0].hasAttribute('role')).toBe(false);
    const chat = host!.querySelector('[data-testid="main-col"]')!.closest('[role="tabpanel"]')!;
    expect(chat.id).toBe('exam-mode-panel-chat');
    expect(chat.getAttribute('aria-labelledby')).toBe('exam-mode-tab-chat');
    expect(mains[0].contains(chat)).toBe(true);

    await act(async () => {
      host!.querySelector<HTMLButtonElement>('[data-testid="exam-mode-form"]')!.click();
    });
    mains = mainLandmarks(host!);
    expect(mains).toHaveLength(1);
    expect(mains[0].hasAttribute('hidden')).toBe(false);
    const form = host!.querySelector('[data-testid="exam-form-panel"]')!;
    expect(form.getAttribute('role')).toBe('tabpanel');
    expect(form.id).toBe('exam-mode-panel-form');
    expect(mains[0].contains(form)).toBe(true);
    expect(host!.querySelector('#exam-mode-panel-chat')?.hasAttribute('hidden')).toBe(true);
  });

  it('KAZI-1550: in the Telegram Mini App (no shell chrome) the page still has exactly one main landmark', async () => {
    tmaRef.value = true;
    useUIStore.getState().setTelegramMiniApp(true);
    pathnameRef.value = '/en/mine';
    await act(async () => {
      root!.render(
        <SessionNavShell locale="en">
          <div data-testid="page">mine</div>
        </SessionNavShell>
      );
    });
    expect(host!.querySelector('[data-testid="exam-mode-switch"]')).toBeNull();
    const mains = mainLandmarks(host!);
    expect(mains).toHaveLength(1);
    expect(mains[0].contains(host!.querySelector('[data-testid="page"]'))).toBe(true);
  });
});
