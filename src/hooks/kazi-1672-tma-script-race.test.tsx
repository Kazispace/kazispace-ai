/**
 * @vitest-environment jsdom
 *
 * KAZI-1672 PR #374 R1-1: `telegram-web-app.js` loads with `strategy="afterInteractive"`
 * now (tma-script.tsx), so it can still be downloading/executing when useTmaInit's mount
 * effect first runs. Before this fix, that one-shot `isTelegramWebApp()` check gave up for
 * good the moment it ran too early -- a real TMA visitor whose script simply hadn't loaded
 * yet would silently never get `setTelegramMiniApp(true)`, `ready()`, the theme, or
 * init-data auth. This file proves the effect now waits for the script via
 * `waitForTmaScript`/`markTmaScriptLoaded` and completes once it arrives late.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore, useUIStore } from '@/lib/store';

const isTma = vi.hoisted(() => ({ value: false }));
const getMeMock = vi.hoisted(() => vi.fn(async () => ({ success: false as const })));
const authTelegramMock = vi.hoisted(() => vi.fn(async (_initData: string) => ({ success: false as const })));

vi.mock('@/lib/telegram', () => ({
  isTelegramWebApp: () => isTma.value,
  getInitData: () => (isTma.value ? 'query_id=1' : ''),
  readyTelegramWebApp: () => undefined,
  expandTelegramWebApp: () => undefined,
  applyTelegramTheme: () => undefined,
}));

vi.mock('@/lib/api-client', () => ({
  getMe: () => getMeMock(),
  authTelegramWebapp: (initData: string) => authTelegramMock(initData),
}));

vi.mock('@/lib/master-session', () => ({
  syncMasterSession: async () => undefined,
}));

vi.mock('@/lib/tma-routing', () => ({
  captureStartParamFromContext: () => null,
}));

import { useTmaInit } from '@/hooks/use-tma-init';
import { markTmaScriptLoaded, resetTmaScriptReadyForTests } from '@/lib/tma-script-ready';

function TmaInitProbe() {
  useTmaInit();
  return null;
}

describe('KAZI-1672 R1-1: TMA init waits for a late-arriving script', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    isTma.value = false;
    getMeMock.mockClear();
    authTelegramMock.mockClear();
    resetTmaScriptReadyForTests();
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: true });
    useUIStore.setState({ isTelegramMiniApp: false, tmaInitComplete: false });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  it('completes TMA init once the script loads after the mount effect already ran', async () => {
    // The script hasn't executed yet at mount time: `window.Telegram` isn't set.
    await act(async () => {
      root!.render(<TmaInitProbe />);
    });
    expect(useUIStore.getState().isTelegramMiniApp).toBe(false);

    // The script finishes loading late, and it turns out this *is* a Telegram client.
    isTma.value = true;
    act(() => {
      markTmaScriptLoaded();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(useUIStore.getState().isTelegramMiniApp).toBe(true);
    expect(useUIStore.getState().tmaInitComplete).toBe(true);
  });

  it('does not flip the flags on for a plain browser visit (script never loads)', async () => {
    await act(async () => {
      root!.render(<TmaInitProbe />);
    });
    // Still waiting on waitForTmaScript's bounded timeout -- nothing it ever calls
    // (markTmaScriptLoaded, authTelegramWebapp) should have fired yet.
    expect(authTelegramMock).not.toHaveBeenCalled();
    expect(useUIStore.getState().isTelegramMiniApp).toBe(false);
    expect(useUIStore.getState().tmaInitComplete).toBe(false);
  });
});
