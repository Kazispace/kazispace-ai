/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const prewarmWechatQrMock = vi.hoisted(() => vi.fn(async () => ({ success: false as const })));
const loadWxLoginScriptMock = vi.hoisted(() => vi.fn(async () => undefined));
const getWechatStatusMock = vi.hoisted(() => vi.fn(async () => ({ enabled: true })));
const isWechatCallbackHostMock = vi.hoisted(() => vi.fn(() => true));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/lib/api-client', () => ({
  requestOtp: vi.fn(),
  verifyOtp: vi.fn(),
  getMe: vi.fn(async () => ({ success: false })),
}));

vi.mock('@/lib/master-session', () => ({
  syncMasterSession: vi.fn(async () => undefined),
}));

// KAZI-1672 (issue 4, R1-2): this is the one test file that turns the WeChat entry ON, to
// check what triggers the backend-writing `start` call (prewarmWechatQr) versus the free,
// static-asset script preload (loadWxLoginScript). kazi-659-login-page.test.tsx deliberately
// keeps the entry off throughout, so it can't cover this.
vi.mock('@/lib/wechat', () => ({
  getWechatStatus: () => getWechatStatusMock(),
  isWechatCallbackHost: () => isWechatCallbackHostMock(),
  prewarmWechatQr: () => prewarmWechatQrMock(),
  loadWxLoginScript: () => loadWxLoginScriptMock(),
}));

import LoginPage from '@/app/[locale]/login/page';
import { useAuthStore } from '@/lib/store';

describe('KAZI-1672 R1-2: WeChat entry intent signals', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    prewarmWechatQrMock.mockClear();
    loadWxLoginScriptMock.mockClear();
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: true });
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

  async function renderWithEntryShown() {
    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });
    // useWechatLoginAvailable resolves asynchronously (getWechatStatus is awaited).
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it('preloads the WeChat script as soon as the entry appears, without calling prewarmWechatQr', async () => {
    await renderWithEntryShown();

    expect(host!.querySelector('[data-testid="login-wechat-entry"]')).not.toBeNull();
    expect(loadWxLoginScriptMock).toHaveBeenCalled();
    expect(prewarmWechatQrMock).not.toHaveBeenCalled();
  });

  it('calls prewarmWechatQr on hover (mouse intent)', async () => {
    await renderWithEntryShown();
    const button = host!.querySelector('[data-testid="login-wechat-entry"]') as HTMLButtonElement;

    await act(async () => {
      // React's onMouseEnter is derived from the native "mouseover" (which bubbles) rather
      // than "mouseenter" (which doesn't) -- dispatch what React actually listens for.
      button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });

    expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
  });

  it('calls prewarmWechatQr on focus (keyboard intent)', async () => {
    await renderWithEntryShown();
    const button = host!.querySelector('[data-testid="login-wechat-entry"]') as HTMLButtonElement;

    await act(async () => {
      button.focus();
    });

    expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
  });

  it('calls prewarmWechatQr on touchstart (touch intent)', async () => {
    await renderWithEntryShown();
    const button = host!.querySelector('[data-testid="login-wechat-entry"]') as HTMLButtonElement;

    await act(async () => {
      button.dispatchEvent(new Event('touchstart', { bubbles: true }));
    });

    expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
  });
});
