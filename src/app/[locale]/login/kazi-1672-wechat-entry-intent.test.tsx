/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const prewarmWechatQrMock = vi.hoisted(() => vi.fn(async () => ({ success: false as const })));
const loadWxLoginScriptMock = vi.hoisted(() => vi.fn(async () => undefined));
const getWechatStatusMock = vi.hoisted(() => vi.fn(async () => ({ enabled: true })));
const requestOtpMock = vi.hoisted(() => vi.fn());
const isWechatCallbackHostMock = vi.hoisted(() => vi.fn(() => true));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
}));

// A stable `t` reference matters here specifically: this file's tests mount
// `WechatQrPanel`, whose own effect depends on `t` -- a fresh function identity on every
// render (as next-intl's real hook never produces) would re-fire that effect every time it
// re-renders from its own state updates, an infinite loop this mock must not manufacture.
vi.mock('next-intl', () => {
  const stableT = (key: string) => key;
  return { useTranslations: () => stableT };
});

vi.mock('@/lib/api-client', () => ({
  requestOtp: requestOtpMock,
  verifyOtp: vi.fn(),
  getMe: vi.fn(async () => ({ success: false })),
}));

vi.mock('@/lib/master-session', () => ({
  syncMasterSession: vi.fn(async () => undefined),
}));

// This is the one test file that turns WeChat sign-in ON: the phone form is always first, the
// card's folded corner switches to the QR step and back, and the backend-writing `start` waits
// for an intent signal on that corner. kazi-659-login-page.test.tsx keeps WeChat off throughout.
vi.mock('@/lib/wechat', () => ({
  getWechatStatus: () => getWechatStatusMock(),
  isWechatCallbackHost: () => isWechatCallbackHostMock(),
  prewarmWechatQr: () => prewarmWechatQrMock(),
  loadWxLoginScript: () => loadWxLoginScriptMock(),
}));

import LoginPage from '@/app/[locale]/login/page';
import { useAuthStore } from '@/lib/store';

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )!.set!;
  nativeSetter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function digitsInput(host: HTMLElement): HTMLInputElement | null {
  return host.querySelector('[data-testid="phone-digits-input"]');
}

function corner(host: HTMLElement): HTMLButtonElement | null {
  return host.querySelector('[data-testid="login-method-corner"]');
}

function qrContainer(host: HTMLElement): HTMLElement | null {
  return host.querySelector('[data-testid="wechat-qr-container"]');
}

function phoneLink(host: HTMLElement): HTMLButtonElement | null {
  return (
    Array.from(host.querySelectorAll('button')).find(
      (b) => b !== corner(host) && b.textContent === 'wechat.usePhone'
    ) ?? null
  );
}

// jsdom has no matchMedia; useHasFinePointer needs one.
function installPointerFine(isFine: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: isFine,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

describe('Phone form first, WeChat QR behind the folded corner', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    prewarmWechatQrMock.mockClear();
    loadWxLoginScriptMock.mockClear();
    requestOtpMock.mockReset();
    installPointerFine(true);
    window.history.replaceState(null, '', '/en/login');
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

  async function renderAndLetWechatStatusResolve() {
    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });
    // useWechatLoginAvailable resolves asynchronously (getWechatStatus is awaited).
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  async function click(button: HTMLButtonElement) {
    await act(async () => {
      button.click();
    });
  }

  it('shows the phone form first, and opening the page never calls the backend-writing start', async () => {
    await renderAndLetWechatStatusResolve();

    expect(digitsInput(host!)).not.toBeNull();
    expect(qrContainer(host!)).toBeNull();
    expect(corner(host!)!.getAttribute('aria-label')).toBe('wechat.scanToLogin');
    expect(loadWxLoginScriptMock).toHaveBeenCalled();
    expect(prewarmWechatQrMock).not.toHaveBeenCalled();
  });

  it('has no corner when WeChat sign-in is off', async () => {
    getWechatStatusMock.mockResolvedValueOnce({ enabled: false });
    await renderAndLetWechatStatusResolve();

    expect(digitsInput(host!)).not.toBeNull();
    expect(corner(host!)).toBeNull();
  });

  it('has no corner on a touch-only device, which cannot scan its own screen', async () => {
    installPointerFine(false);
    await renderAndLetWechatStatusResolve();

    expect(digitsInput(host!)).not.toBeNull();
    expect(corner(host!)).toBeNull();
  });

  it('opens on the QR step for ?method=wechat, once: the parameter leaves the URL, redirect stays', async () => {
    window.history.replaceState(null, '', '/en/login?method=wechat&redirect=%2Fen%2Fchat');
    await renderAndLetWechatStatusResolve();

    expect(qrContainer(host!)).not.toBeNull();
    expect(window.location.search).toBe('?redirect=%2Fen%2Fchat');

    await click(corner(host!)!);
    expect(digitsInput(host!)).not.toBeNull();
  });

  it('the corner switches to the QR step and back, keeping the typed number', async () => {
    await renderAndLetWechatStatusResolve();
    act(() => {
      setInputValue(digitsInput(host!)!, '5551234');
    });

    await click(corner(host!)!);
    expect(qrContainer(host!)).not.toBeNull();
    expect(digitsInput(host!)).toBeNull();
    expect(prewarmWechatQrMock).toHaveBeenCalled();
    expect(corner(host!)!.getAttribute('aria-label')).toBe('wechat.usePhone');

    await click(corner(host!)!);
    expect(qrContainer(host!)).toBeNull();
    expect(digitsInput(host!)!.value).toBe('5551234');
  });

  it('the text link under the QR code also returns to the phone form', async () => {
    await renderAndLetWechatStatusResolve();
    await click(corner(host!)!);
    await click(phoneLink(host!)!);

    expect(qrContainer(host!)).toBeNull();
    expect(digitsInput(host!)).not.toBeNull();
  });

  it('cannot switch while a code is being requested, and is gone on the code step', async () => {
    let resolveOtp!: (value: unknown) => void;
    requestOtpMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveOtp = resolve; })
    );
    await renderAndLetWechatStatusResolve();
    act(() => {
      setInputValue(digitsInput(host!)!, '2025550123');
    });
    await act(async () => {
      host!.querySelector('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true })
      );
    });
    expect(requestOtpMock).toHaveBeenCalledTimes(1);
    expect(corner(host!)!.disabled).toBe(true);

    await act(async () => {
      resolveOtp({ success: true, attempt: {} });
    });
    expect(digitsInput(host!)).toBeNull();
    expect(corner(host!)).toBeNull();
  });

  describe('intent on the corner starts the QR work ahead of the click', () => {
    it.each([
      // React derives onMouseEnter from the native "mouseover", which bubbles.
      ['hover', (b: HTMLElement) => b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))],
      ['focus', (b: HTMLElement) => b.focus()],
      ['touchstart', (b: HTMLElement) => b.dispatchEvent(new Event('touchstart', { bubbles: true }))],
    ])('on %s', async (_name, signal) => {
      await renderAndLetWechatStatusResolve();
      await act(async () => {
        signal(corner(host!)!);
      });

      expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
      expect(qrContainer(host!)).toBeNull();
    });
  });
});
