/**
 * @vitest-environment jsdom
 */
// KAZI-1836: who runs the usage-time heartbeat, and with which surface (ai#448 review P3-1).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  auth: { ready: true, authenticated: true },
  userId: 7 as number | null,
  tma: false,
  start: vi.fn(),
  stop: vi.fn(),
}));

vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => m.auth }));
vi.mock('@/lib/store', () => ({
  useAuthStore: (sel: (s: { user: { id: number } | null }) => unknown) =>
    sel({ user: m.userId === null ? null : { id: m.userId } }),
  useUIStore: (sel: (s: { isTelegramMiniApp: boolean }) => unknown) => sel({ isTelegramMiniApp: m.tma }),
}));
vi.mock('@/lib/activity/heartbeat', () => ({ startHeartbeat: m.start }));
// The workspace layout's other children are not under test here.
vi.mock('@/components/age/age-prompt', () => ({ AgePrompt: () => null }));
vi.mock('@/components/messages/messages-summary-sync', () => ({ MessagesSummarySync: () => null }));
vi.mock('@/components/session-nav', () => ({ SessionNavShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/spaces/space-workspace-keep-alive', () => ({
  SpaceWorkspaceKeepAlive: ({ children }: { children: React.ReactNode }) => children,
}));

import WorkspaceLayout from '@/app/[locale]/(workspace)/layout';
import { ActivityHeartbeat } from './activity-heartbeat';

let root: Root;
let host: HTMLDivElement;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  m.auth = { ready: true, authenticated: true };
  m.userId = 7;
  m.tma = false;
  m.start.mockReset().mockImplementation(() => m.stop);
  m.stop.mockReset();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

const show = (el: React.ReactElement) => act(() => root.render(el));

describe('ActivityHeartbeat', () => {
  it('runs as web for a signed-in user', () => {
    show(<ActivityHeartbeat />);
    expect(m.start.mock.calls).toEqual([['web']]);
  });

  it('runs as tma inside the Telegram Mini App', () => {
    m.tma = true;
    show(<ActivityHeartbeat />);
    expect(m.start.mock.calls).toEqual([['tma']]);
  });

  it('does not run before auth is known, or for nobody', () => {
    m.auth = { ready: false, authenticated: false };
    show(<ActivityHeartbeat />);
    m.auth = { ready: true, authenticated: false };
    show(<ActivityHeartbeat />);
    expect(m.start).not.toHaveBeenCalled();
  });

  it('another user signing in stops the old beats and starts their own', () => {
    show(<ActivityHeartbeat />);
    m.userId = 8;
    show(<ActivityHeartbeat />);
    expect(m.stop).toHaveBeenCalledTimes(1);
    expect(m.start).toHaveBeenCalledTimes(2);
  });

  it('signing out stops it and starts nothing', () => {
    show(<ActivityHeartbeat />);
    m.auth = { ready: true, authenticated: false };
    m.userId = null;
    show(<ActivityHeartbeat />);
    expect(m.stop).toHaveBeenCalledTimes(1);
    expect(m.start).toHaveBeenCalledTimes(1);
  });

  it('is mounted by the signed-in workspace layout', () => {
    show(<WorkspaceLayout params={{ locale: 'en' }}>{null}</WorkspaceLayout>);
    expect(m.start.mock.calls).toEqual([['web']]);
  });
});
