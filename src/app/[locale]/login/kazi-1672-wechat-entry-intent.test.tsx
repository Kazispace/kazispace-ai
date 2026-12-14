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

// A stable `t` reference matters here specifically: this file's auto-advance tests mount
// `WechatQrPanel`, whose own effect depends on `t` -- a fresh function identity on every
// render (as next-intl's real hook never produces) would re-fire that effect every time it
// re-renders from its own state updates, an infinite loop this mock must not manufacture.
vi.mock('next-intl', () => {
  const stableT = (key: string) => key;
  return { useTranslations: () => stableT };
});

vi.mock('@/lib/api-client', () => ({
  requestOtp: vi.fn(),
  verifyOtp: vi.fn(),
  getMe: vi.fn(async () => ({ success: false })),
}));

vi.mock('@/lib/master-session', () => ({
  syncMasterSession: vi.fn(async () => undefined),
}));

// KAZI-1672 (issue 4, R2): this is the one test file that turns the WeChat entry ON, to check
// the QR step's auto-advance (no click needed once the entry resolves available) and, once a
// visitor has gone "back" to the phone form, the intent-signal gating (hover/focus/touchstart)
// on re-entering it manually. kazi-659-login-page.test.tsx deliberately keeps the entry off
// throughout, so it can't cover either.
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

function wechatEntryButton(host: HTMLElement): HTMLButtonElement | null {
  return host.querySelector('[data-testid="login-wechat-entry"]');
}

function qrContainer(host: HTMLElement): HTMLElement | null {
  return host.querySelector('[data-testid="wechat-qr-container"]');
}

function backButton(host: HTMLElement): HTMLButtonElement | null {
  return Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'back') ?? null;
}

// jsdom has no matchMedia; useHasFinePointer (gating the auto-advance on a mouse/trackpad
// device, #374 follow-up) needs one. `isFine` flips per test for the touch-only coverage below.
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

describe('KAZI-1672 R2: WeChat entry auto-advance and intent signals', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    prewarmWechatQrMock.mockClear();
    loadWxLoginScriptMock.mockClear();
    installPointerFine(true);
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

  it('opens straight on the QR step once the entry resolves available -- no click, no WeChat button shown', async () => {
    await renderAndLetWechatStatusResolve();

    expect(loadWxLoginScriptMock).toHaveBeenCalled();
    expect(qrContainer(host!)).not.toBeNull();
    expect(wechatEntryButton(host!)).toBeNull();
    // WechatQrPanel itself calls prewarmWechatQr on mount -- no hover/focus/touch needed.
    expect(prewarmWechatQrMock).toHaveBeenCalled();
  });

  it('does not auto-advance if the visitor had already started typing a phone number', async () => {
    // getWechatStatus normally resolves within the same microtask flush as the initial
    // render (nothing in these tests makes it actually async), so there's no window to type
    // into the phone field before `wechatAvailable` resolves unless we hold it open ourselves.
    let resolveStatus!: (value: { enabled: boolean }) => void;
    getWechatStatusMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveStatus = resolve; })
    );

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    // Still the phone step: wechatAvailable hasn't resolved yet.
    expect(digitsInput(host!)).not.toBeNull();
    act(() => {
      setInputValue(digitsInput(host!)!, '5551234');
    });

    resolveStatus({ enabled: true });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(qrContainer(host!)).toBeNull();
    expect(digitsInput(host!)!.value).toBe('5551234');
    expect(wechatEntryButton(host!)).not.toBeNull();
  });

  it('going back from the auto-shown QR step returns to the phone form and stays there', async () => {
    await renderAndLetWechatStatusResolve();
    expect(qrContainer(host!)).not.toBeNull();

    await act(async () => {
      backButton(host!)!.click();
    });

    expect(qrContainer(host!)).toBeNull();
    expect(wechatEntryButton(host!)).not.toBeNull();

    // Letting any further microtasks flush must not bounce back into the QR step --
    // the auto-advance only ever fires once.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(qrContainer(host!)).toBeNull();
    expect(wechatEntryButton(host!)).not.toBeNull();
  });

  it('does not auto-advance on a touch-only device, even once WeChat is available', async () => {
    installPointerFine(false);

    await renderAndLetWechatStatusResolve();

    // A touch-only visitor can't scan a QR code on the same screen it's shown on, so
    // the auto-advance stays off for them -- they still get the old click-triggered entry.
    expect(qrContainer(host!)).toBeNull();
    expect(wechatEntryButton(host!)).not.toBeNull();

    await act(async () => {
      wechatEntryButton(host!)!.click();
    });
    expect(qrContainer(host!)).not.toBeNull();
  });

  describe('once back on the phone form, the WeChat button still gates the backend-writing call on intent', () => {
    async function goBackToPhoneForm() {
      await renderAndLetWechatStatusResolve();
      await act(async () => {
        backButton(host!)!.click();
      });
      prewarmWechatQrMock.mockClear();
    }

    it('calls prewarmWechatQr on hover (mouse intent)', async () => {
      await goBackToPhoneForm();
      const button = wechatEntryButton(host!)!;

      await act(async () => {
        // React's onMouseEnter is derived from the native "mouseover" (which bubbles) rather
        // than "mouseenter" (which doesn't) -- dispatch what React actually listens for.
        button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });

      expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
    });

    it('calls prewarmWechatQr on focus (keyboard intent)', async () => {
      await goBackToPhoneForm();
      const button = wechatEntryButton(host!)!;

      await act(async () => {
        button.focus();
      });

      expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
    });

    it('calls prewarmWechatQr on touchstart (touch intent)', async () => {
      await goBackToPhoneForm();
      const button = wechatEntryButton(host!)!;

      await act(async () => {
        button.dispatchEvent(new Event('touchstart', { bubbles: true }));
      });

      expect(prewarmWechatQrMock).toHaveBeenCalledTimes(1);
    });
  });
});
