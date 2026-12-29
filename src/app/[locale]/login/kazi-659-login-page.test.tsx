/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getPendingOtpPhone } from '@/lib/auth';
import { BUNDLED_DIRECTORY, setSession } from '@/lib/region';
import { useAuthStore } from '@/lib/store';
import type { User } from '@/types';

const requestOtpMock = vi.hoisted(() => vi.fn());
const verifyOtpMock = vi.hoisted(() => vi.fn());
const getMeMock = vi.hoisted(() => vi.fn());
const replaceMock = vi.hoisted(() => vi.fn());
const pushMock = vi.hoisted(() => vi.fn());
const prefetchMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock, prefetch: prefetchMock }),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/lib/api-client', () => ({
  requestOtp: (phone: string) => requestOtpMock(phone),
  verifyOtp: (phone: string, otp: string, attempt: unknown) =>
    verifyOtpMock(phone, otp, attempt),
  getMe: () => getMeMock(),
}));

const syncMasterSessionMock = vi.hoisted(() => vi.fn(async () => undefined as string | undefined));
vi.mock('@/lib/master-session', () => ({
  syncMasterSession: () => syncMasterSessionMock(),
}));

// KAZI-1626: this file is about the phone/OTP flow; the WeChat entry (a separate feature,
// covered by its own tests) must stay off here regardless of what it would call.
vi.mock('@/lib/wechat', () => ({
  getWechatStatus: async () => ({ enabled: false }),
  isWechatCallbackHost: () => false,
  prewarmWechatQr: vi.fn(async () => ({ success: false as const })),
  loadWxLoginScript: vi.fn(async () => undefined),
}));

import LoginPage from '@/app/[locale]/login/page';
import { LoginIntro } from '@/components/home/login-intro';

// React tracks the last value it set on a controlled input via a wrapped
// property setter; assigning `.value` directly and dispatching 'input' is a
// no-op from React's perspective. Go through the native setter instead.
function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )!.set!;
  nativeSetter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// KAZI-1672: same reasoning as setInputValue, for the new country <select>.
function selectCountry(select: HTMLSelectElement, code: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value'
  )!.set!;
  nativeSetter.call(select, code);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function digitsInput(host: HTMLElement): HTMLInputElement {
  return host.querySelector('[data-testid="phone-digits-input"]') as HTMLInputElement;
}

function countrySelect(host: HTMLElement): HTMLSelectElement {
  return host.querySelector('[data-testid="phone-country-select"]') as HTMLSelectElement;
}

function sampleUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    displayName: 'Ada',
    createdAt: '2026-08-17T00:00:00Z',
    updatedAt: '2026-08-17T00:00:00Z',
    ...overrides,
  };
}

function writeRegionSession(token: string) {
  setSession({
    token,
    home_api_base: 'https://bot.kazispace.ai',
    data_region: 'global',
    directory_version: BUNDLED_DIRECTORY.directory_version,
  });
}

describe('KAZI-659 /login page', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // jsdom has no matchMedia; useHasFinePointer (gating the WeChat corner)
    // needs one unconditionally, even in this file where WeChat itself is off.
    // Fine-pointer by default -- this file isn't testing the touch-only path.
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });

  beforeEach(() => {
    requestOtpMock.mockReset();
    verifyOtpMock.mockReset();
    getMeMock.mockReset();
    replaceMock.mockReset();
    pushMock.mockReset();
    prefetchMock.mockReset();
    syncMasterSessionMock.mockReset();
    syncMasterSessionMock.mockImplementation(async () => undefined);
    sessionStorage.clear();
    localStorage.clear();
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
    sessionStorage.clear();
    localStorage.clear();
  });

  // KAZI-1245 (kazispace-ui Homepage 0.4; Owen, 2026-11-04: "Make 注册 open a screen titled 注册").
  it('opened from Sign up (mode=signup): titled signUpTitle, with a switch to log in', async () => {
    window.history.replaceState(null, '', '/zh/login?redirect=%2Fzh%2Fspaces&mode=signup');
    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'zh' }} searchParams={{ mode: 'signup' }} />);
    });
    expect(host!.querySelector('[data-testid="login-title"]')?.textContent).toBe('signUpTitle');
    const sw = host!.querySelector('[data-testid="login-switch"]')!;
    expect(sw.textContent).toContain('haveAccount');
    // zh defaults the country to +86 already (KAZI-1672 item 3), so only the digits are typed.
    await act(async () => setInputValue(digitsInput(host!), '13262788342'));
    // Switching keeps the number typed so far, and the URL (redirect stays, mode goes).
    await act(async () => (sw.querySelector('button') as HTMLButtonElement).click());
    expect(host!.querySelector('[data-testid="login-title"]')?.textContent).toBe('title');
    expect(host!.querySelector('[data-testid="login-switch"]')?.textContent).toContain('noAccount');
    expect(digitsInput(host!).value).toBe('13262788342');
    expect(window.location.search).toBe('?redirect=%2Fzh%2Fspaces');
    await act(async () => (host!.querySelector('[data-testid="login-switch"] button') as HTMLButtonElement).click());
    expect(host!.querySelector('[data-testid="login-title"]')?.textContent).toBe('signUpTitle');
    expect(window.location.search).toBe('?redirect=%2Fzh%2Fspaces&mode=signup');
  });

  // Review of #282: the title must be right on first paint (server HTML), not after an effect.
  it('server HTML is already titled signUpTitle when opened with mode=signup', () => {
    const html = renderToStaticMarkup(<LoginPage params={{ locale: 'zh' }} searchParams={{ mode: 'signup' }} />);
    expect(html).toMatch(/data-testid="login-title"[^>]*>signUpTitle</);
    expect(renderToStaticMarkup(<LoginPage params={{ locale: 'zh' }} searchParams={{}} />)).toMatch(
      /data-testid="login-title"[^>]*>title</
    );
    expect(renderToStaticMarkup(<LoginPage params={{ locale: 'zh' }} searchParams={{ mode: ['signup', 'x'] }} />)).toMatch(
      /data-testid="login-title"[^>]*>signUpTitle</
    );
  });

  it('KAZI-1562: says what KaziSpace is: the tagline under the logo, and the desktop intro', () => {
    const html = renderToStaticMarkup(<LoginPage params={{ locale: 'en' }} />);
    expect(html).toContain('data-testid="login-tagline"');
    expect(html).toContain('>tagline<');
    // The left half: the hero line, the three features and the technology names. Hidden below 1024px.
    expect(html).toMatch(/class="hidden [^"]*lg:flex[^"]*" data-testid="login-intro"/);
    for (const k of ['hero.title', 'features.micro.title', 'features.adaptive.title', 'features.feedback.title'])
      expect(html).toContain(k);
    expect(html).toContain('tech.native.title · tech.memory.title · tech.react.title');
    // The server does not know the site, so it draws no chips rather than the wrong ones.
    expect(html).not.toContain('data-exam=');
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*data-testid="login-title"/);
  });

  it('KAZI-1562: the intro draws the site\'s exams once mounted: two on kazispace.ai, five on .cn', async () => {
    // jsdom runs on a preview host, where `?site=cn` previews the kazispace.cn version.
    for (const [search, want] of [
      ['', ['cambridge', 'ielts']],
      ['?site=cn', ['cambridge', 'ielts', 'gaokao', 'cet', 'kaoyan']],
    ] as const) {
      window.history.replaceState(null, '', `/en/login${search}`);
      await act(async () => {
        root!.unmount();
        root = createRoot(host!);
        root.render(<LoginIntro />);
      });
      expect(Array.from(host!.querySelectorAll('[data-exam]'), (e) => e.getAttribute('data-exam'))).toEqual(want);
      // Homepage 0.9: the China site's left half says the China homepage's words.
      const text = host!.textContent ?? '';
      expect(text.includes('china.agent.memory.title')).toBe(search !== '');
      expect(text.includes('china.tech.review.title · ')).toBe(search !== '');
      expect(text.includes('features.micro.title')).toBe(search === '');
    }
    window.history.replaceState(null, '', '/');
  });

  it('opened any other way: titled title, with a switch to sign up', async () => {
    window.history.replaceState(null, '', '/zh/login?redirect=%2Fzh%2Fchat');
    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'zh' }} />);
    });
    expect(host!.querySelector('[data-testid="login-title"]')?.textContent).toBe('title');
    expect(host!.querySelector('[data-testid="login-switch"]')?.textContent).toContain('noAccount');
    expect(host!.querySelector('[data-testid="login-switch"] button')?.textContent).toBe('switchToSignUp');
  });

  it('renders the phone entry form when logged out and session is ready', async () => {
    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    expect(host?.querySelector('input[type="tel"]')).not.toBeNull();
    expect(host?.textContent).toContain('sendCode');
  });

  it('shows a validation error for a phone number outside the supported regions', async () => {
    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    const form = host!.querySelector('form') as HTMLFormElement;

    // en defaults to +1, which requires exactly 10 digits -- 7 digits is too short.
    await act(async () => {
      setInputValue(digitsInput(host!), '5550100');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(host?.textContent).toContain('phoneInvalid');
    expect(requestOtpMock).not.toHaveBeenCalled();
  });

  it('requests an OTP for a valid phone and advances to the code entry step', async () => {
    requestOtpMock.mockResolvedValue({
      success: true,
      attempt: { id: 'attempt-1' },
    });

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    const form = host!.querySelector('form') as HTMLFormElement;

    await act(async () => {
      selectCountry(countrySelect(host!), '+7');
    });
    await act(async () => {
      setInputValue(digitsInput(host!), '7001234567');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(requestOtpMock).toHaveBeenCalledWith('+77001234567');
    expect(host?.textContent).toContain('otpLabel');
    expect(host?.querySelector('[data-testid="phone-digits-input"]')).toBeNull();
  });

  it('surfaces the request error and stays on the phone step when requestOtp fails', async () => {
    requestOtpMock.mockResolvedValue({ success: false, error: 'sendCodeFailed' });

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    const form = host!.querySelector('form') as HTMLFormElement;

    await act(async () => {
      selectCountry(countrySelect(host!), '+7');
    });
    await act(async () => {
      setInputValue(digitsInput(host!), '7001234567');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(host?.textContent).toContain('sendCodeFailed');
    expect(host?.querySelector('[data-testid="phone-digits-input"]')).not.toBeNull();
  });

  // Real bug found via manual review: apiRequest's catch-all network-error
  // branch (api-client.ts) sets `error` to the raw `err.message` -- for a
  // thrown fetch() failure that's the literal browser string "Failed to
  // fetch", which `result.error || t(...)` then rendered straight into the
  // UI verbatim. `errorCode: 'NETWORK_ERROR'` was already set alongside it
  // and simply never checked. Assert the translated key wins instead.
  it('shows the translated network-error message, not the raw fetch() error string', async () => {
    requestOtpMock.mockResolvedValue({
      success: false,
      error: 'Failed to fetch',
      errorCode: 'NETWORK_ERROR',
    });

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    const form = host!.querySelector('form') as HTMLFormElement;

    await act(async () => {
      selectCountry(countrySelect(host!), '+7');
    });
    await act(async () => {
      setInputValue(digitsInput(host!), '7001234567');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(host?.textContent).toContain('networkError');
    expect(host?.textContent).not.toContain('Failed to fetch');
  });

  it('shows the "session expired" banner from ?expired=1', async () => {
    window.history.replaceState(null, '', '/en/login?expired=1');

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('sessionExpiredContent');
  });

  it('restores a pending phone number left over from a previous OTP attempt', async () => {
    sessionStorage.setItem('kazi_pending_otp_phone', '+77001234567');
    expect(getPendingOtpPhone()).toBe('+77001234567');

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    expect(countrySelect(host!).value).toBe('+7');
    expect(digitsInput(host!).value).toBe('7001234567');
  });

  // KAZI-1672 decision note: a persistent, cross-visit remembered phone was dropped -- on a
  // shared/public computer the next visitor would see the previous signer's number prefilled.
  // Regression: a leftover `kazi_remembered_phone` key (e.g. from before this reversal, or an
  // old build still writing it) must never resurface as a prefill.
  it('never prefills from a leftover remembered-phone key in localStorage', async () => {
    localStorage.setItem('kazi_remembered_phone', '+8613800138000');

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    expect(countrySelect(host!).value).toBe('+1');
    expect(digitsInput(host!).value).toBe('');
  });

  // R1-3 (PR #374 review): the reversal's whole point was that this key shouldn't sit in
  // plaintext on a shared/public computer -- not reading it for a prefill isn't enough,
  // it needs to actually be gone.
  it('clears a leftover remembered-phone key from localStorage outright', async () => {
    localStorage.setItem('kazi_remembered_phone', '+8613800138000');

    await act(async () => {
      root!.render(<LoginPage params={{ locale: 'en' }} />);
    });

    expect(localStorage.getItem('kazi_remembered_phone')).toBeNull();
  });

  // Regression for KAZI-577 R1: "token-without-user is invalid" — the login
  // page must derive `resuming`/redirect purely from the auth store (authReady,
  // isLoggedIn, user), and must never redirect on isLoggedIn without a real user.
  describe('KAZI-577 R1 regression — session resume state machine', () => {
    it('shows the resuming spinner (not the form) while authReady is false', async () => {
      useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });

      await act(async () => {
        root!.render(<LoginPage params={{ locale: 'en' }} />);
      });

      expect(host?.querySelector('input[type="tel"]')).toBeNull();
      expect(replaceMock).not.toHaveBeenCalled();
    });

    // KAZI-1672: a slow/retrying session resume (getMe() can retry with up to 20s timeouts)
    // must not hold the phone form hostage — the screen falls back to it after a short grace
    // period even while authReady is still false.
    it('falls back to the phone form once the resume grace period elapses, still with authReady false', async () => {
      vi.useFakeTimers();
      useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });
      try {
        await act(async () => {
          root!.render(<LoginPage params={{ locale: 'en' }} />);
        });
        expect(host?.querySelector('input[type="tel"]')).toBeNull();

        await act(async () => {
          vi.advanceTimersByTime(1000);
        });

        expect(useAuthStore.getState().authReady).toBe(false);
        expect(host?.querySelector('input[type="tel"]')).not.toBeNull();
        expect(replaceMock).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not redirect on isLoggedIn=true with a null user (invalid state)', async () => {
      useAuthStore.setState({
        token: 'stale-token',
        user: null,
        isLoggedIn: true,
        authReady: true,
      });

      await act(async () => {
        root!.render(<LoginPage params={{ locale: 'en' }} />);
      });

      expect(replaceMock).not.toHaveBeenCalled();
      // Falls back to the interactive phone form rather than a stuck spinner.
      expect(host?.querySelector('input[type="tel"]')).not.toBeNull();
    });

    it('redirects to /chat once authReady, isLoggedIn, and a real user all agree', async () => {
      useAuthStore.setState({
        token: 'tok',
        user: sampleUser(),
        isLoggedIn: true,
        authReady: true,
      });

      await act(async () => {
        root!.render(<LoginPage params={{ locale: 'en' }} />);
      });

      expect(replaceMock).toHaveBeenCalledWith('/en/chat');
    });
  });

  // Review follow-up (PR #215): the suite above only exercised requestOtp and
  // the resume state machine, never the OTP-verify path itself -- the actual
  // "key interaction" (submit the code, log a real user in) the ticket's AC
  // asks each page to cover.
  describe('OTP verify — main path', () => {
    const validPhone = '+77001234567';

    function otpInput(): HTMLInputElement {
      return host!.querySelector('input[type="text"]') as HTMLInputElement;
    }

    function currentForm(): HTMLFormElement {
      return host!.querySelector('form') as HTMLFormElement;
    }

    async function advanceToOtpStep() {
      requestOtpMock.mockResolvedValue({ success: true, attempt: { id: 'attempt-1' } });
      await act(async () => {
        root!.render(<LoginPage params={{ locale: 'en' }} />);
      });
      // en defaults to +1; select +7 to match validPhone.
      await act(async () => {
        selectCountry(countrySelect(host!), '+7');
      });
      await act(async () => {
        setInputValue(digitsInput(host!), '7001234567');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    }

    beforeEach(() => {
      // Matches the token verifyOtp will report, so useAuthStore's login()
      // doesn't warn about a session/token mismatch (KAZI-533).
      writeRegionSession('otp-session-token');
    });

    it('does not call verifyOtp before a full 6-digit code is entered', async () => {
      await advanceToOtpStep();

      await act(async () => {
        setInputValue(otpInput(), '123');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(verifyOtpMock).not.toHaveBeenCalled();
    });

    it('verifies a 6-digit code, prefers getMe over the OTP-issued user, logs in, and pushes to chat', async () => {
      await advanceToOtpStep();
      verifyOtpMock.mockResolvedValue({
        success: true,
        data: { token: 'otp-session-token', user: sampleUser({ id: 'otp-user' }) },
      });
      getMeMock.mockResolvedValue({
        success: true,
        data: sampleUser({ id: 'me-user', displayName: 'FromMe' }),
      });

      await act(async () => {
        setInputValue(otpInput(), '123456');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(verifyOtpMock).toHaveBeenCalledWith(validPhone, '123456', { id: 'attempt-1' });
      expect(getMeMock).toHaveBeenCalled();
      expect(useAuthStore.getState().isLoggedIn).toBe(true);
      expect(useAuthStore.getState().user).toMatchObject({ id: 'me-user' });
      // +7 numbers infer `ru` as the Language Preference with no manual/profile
      // override (SDD §11.2-A) -- this is not the default `/en/chat`.
      expect(pushMock).toHaveBeenCalledWith('/ru/chat');
    });

    // KAZI-1245 login speed-up: the next page starts loading as soon as the code is accepted,
    // and the sign-in screen does not wait for the default chat session.
    it('starts loading the next page before /me answers, and does not wait for the chat session', async () => {
      await advanceToOtpStep();
      verifyOtpMock.mockResolvedValue({
        success: true,
        data: { token: 'otp-session-token', user: sampleUser({ id: 'otp-user' }) },
      });
      let resolveMe!: (v: unknown) => void;
      getMeMock.mockReturnValue(new Promise((r) => (resolveMe = r)));
      syncMasterSessionMock.mockReturnValue(new Promise(() => {})); // never answers

      await act(async () => setInputValue(otpInput(), '123456'));
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      // Same language rule as the navigation (+7 → ru), so the prefetched page is the one opened.
      expect(prefetchMock).toHaveBeenCalledWith('/ru/chat');
      expect(pushMock).not.toHaveBeenCalled();
      // The code is accepted: the card already says the app is opening, before /me answers.
      expect(host!.querySelector('[data-testid="login-entering"]')?.textContent).toBe('entering');

      await act(async () => resolveMe({ success: true, data: sampleUser({ id: 'me-user' }) }));
      expect(syncMasterSessionMock).toHaveBeenCalled();
      expect(pushMock).toHaveBeenCalledWith('/ru/chat');
      // Signed in and opening: the card says so instead of a bare spinner.
      expect(host!.querySelector('[data-testid="login-entering"]')?.textContent).toBe('entering');
    });

    it('falls back to the OTP-issued user when getMe fails after a successful verify', async () => {
      await advanceToOtpStep();
      verifyOtpMock.mockResolvedValue({
        success: true,
        data: { token: 'otp-session-token', user: sampleUser({ id: 'otp-fallback-user' }) },
      });
      getMeMock.mockResolvedValue({ success: false });

      await act(async () => {
        setInputValue(otpInput(), '123456');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(useAuthStore.getState().isLoggedIn).toBe(true);
      expect(useAuthStore.getState().user).toMatchObject({ id: 'otp-fallback-user' });
      expect(pushMock).toHaveBeenCalledWith('/ru/chat');
    });

    it('honors a same-origin ?redirect= target instead of the default /chat destination', async () => {
      window.history.replaceState(null, '', '/en/login?redirect=/en/jobs');
      await advanceToOtpStep();
      verifyOtpMock.mockResolvedValue({
        success: true,
        data: { token: 'otp-session-token', user: sampleUser({ id: 'otp-user' }) },
      });
      getMeMock.mockResolvedValue({ success: true, data: sampleUser({ id: 'otp-user' }) });

      await act(async () => {
        setInputValue(otpInput(), '123456');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      // switchLocalePath rewrites the redirect's locale segment to the
      // resolved target locale (ru for a +7 phone), it doesn't drop it.
      expect(pushMock).toHaveBeenCalledWith('/ru/jobs');
    });

    it('surfaces a verify error and stays on the OTP step when verifyOtp fails', async () => {
      await advanceToOtpStep();
      verifyOtpMock.mockResolvedValue({ success: false, error: 'invalidCodeFailed' });

      await act(async () => {
        setInputValue(otpInput(), '000000');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(host?.textContent).toContain('invalidCodeFailed');
      expect(otpInput()).not.toBeNull();
      expect(pushMock).not.toHaveBeenCalled();
      expect(useAuthStore.getState().isLoggedIn).toBe(false);
    });

    it('shows the translated network-error message on verify, not the raw fetch() error string', async () => {
      await advanceToOtpStep();
      verifyOtpMock.mockResolvedValue({
        success: false,
        error: 'Failed to fetch',
        errorCode: 'NETWORK_ERROR',
      });

      await act(async () => {
        setInputValue(otpInput(), '123456');
      });
      await act(async () => {
        currentForm().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(host?.textContent).toContain('networkError');
      expect(host?.textContent).not.toContain('Failed to fetch');
    });
  });
});
