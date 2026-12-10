/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

import { setPendingWechatLogin, getPendingWechatLogin } from '@/lib/wechat';
import { BUNDLED_DIRECTORY, setSession } from '@/lib/region';
import { useAuthStore } from '@/lib/store';

const replaceMock = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

const exchangeWechatCodeMock = vi.hoisted(() => vi.fn());
const getMeMock = vi.hoisted(() => vi.fn());
const syncMasterSessionMock = vi.hoisted(() => vi.fn(async () => undefined as string | undefined));

vi.mock('@/lib/wechat', async () => {
  const actual = await vi.importActual<typeof import('@/lib/wechat')>('@/lib/wechat');
  return { ...actual, exchangeWechatCode: (input: unknown) => exchangeWechatCodeMock(input) };
});

vi.mock('@/lib/api-client', () => ({
  getMe: () => getMeMock(),
}));

vi.mock('@/lib/master-session', () => ({
  syncMasterSession: () => syncMasterSessionMock(),
}));

import WechatCallbackPage from '@/app/[locale]/login/wechat/callback/page';

describe('KAZI-1626 R1-4 /login/wechat/callback', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    exchangeWechatCodeMock.mockReset();
    getMeMock.mockReset();
    getMeMock.mockResolvedValue({ success: false });
    syncMasterSessionMock.mockReset();
    syncMasterSessionMock.mockImplementation(async () => undefined);
    replaceMock.mockReset();
    sessionStorage.clear();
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
  });

  it('rejects a replayed/mismatched callback without calling exchange, and strips the URL', async () => {
    window.history.replaceState(null, '', '/en/login/wechat/callback?code=abc&state=does-not-match');
    setPendingWechatLogin({ state: 'real-state', verifier: 'v1', redirect: null });

    await act(async () => {
      root!.render(<WechatCallbackPage params={{ locale: 'en' }} />);
    });

    expect(exchangeWechatCodeMock).not.toHaveBeenCalled();
    expect(host?.textContent).toContain('wechat.callbackInvalid');
    expect(window.location.search).toBe('');
    // The pending attempt is untouched -- a real retry (with the real state) must still work.
    expect(getPendingWechatLogin()).toEqual({ state: 'real-state', verifier: 'v1', redirect: null });
  });

  it('on a failed exchange (e.g. VERIFIER_MISMATCH), does not clear the pending attempt so a retry can still work', async () => {
    window.history.replaceState(null, '', '/en/login/wechat/callback?code=abc&state=s1');
    setPendingWechatLogin({ state: 's1', verifier: 'v1', redirect: null });
    exchangeWechatCodeMock.mockResolvedValue({
      success: false,
      error: 'bad verifier',
      errorCode: 'VERIFIER_MISMATCH',
    });

    await act(async () => {
      root!.render(<WechatCallbackPage params={{ locale: 'en' }} />);
    });

    expect(exchangeWechatCodeMock).toHaveBeenCalledWith({ code: 'abc', state: 's1', verifier: 'v1' });
    expect(host?.textContent).toContain('wechat.callbackInvalid');
    expect(window.location.search).toBe('');
    expect(getPendingWechatLogin()).toEqual({ state: 's1', verifier: 'v1', redirect: null });
  });

  it('on a login success, clears the pending attempt and completes sign-in', async () => {
    window.history.replaceState(null, '', '/en/login/wechat/callback?code=abc&state=s1');
    setPendingWechatLogin({ state: 's1', verifier: 'v1', redirect: '/en/chat' });
    // Matches the token the mocked exchange reports, so login() doesn't warn about a
    // session/token mismatch (KAZI-533) -- same pattern as the OTP login page's own tests.
    setSession({
      token: 'tok-1',
      home_api_base: 'https://api.kazispace.cn',
      data_region: 'cn-mainland',
      directory_version: BUNDLED_DIRECTORY.directory_version,
    });
    exchangeWechatCodeMock.mockResolvedValue({
      success: true,
      data: {
        status: 'login',
        success: true,
        token: 'tok-1',
        user: { id: 'u1', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
        home_api_base: 'https://api.kazispace.cn',
        data_region: 'cn-mainland',
        directory_version: 1,
      },
    });

    await act(async () => {
      root!.render(<WechatCallbackPage params={{ locale: 'en' }} />);
    });

    expect(getPendingWechatLogin()).toBeNull();
    expect(useAuthStore.getState().isLoggedIn).toBe(true);
    expect(replaceMock).toHaveBeenCalledWith('/en/chat');
  });

  it('on bind_required, clears the pending attempt and shows the bind-phone step', async () => {
    window.history.replaceState(null, '', '/en/login/wechat/callback?code=abc&state=s1');
    setPendingWechatLogin({ state: 's1', verifier: 'v1', redirect: null });
    exchangeWechatCodeMock.mockResolvedValue({
      success: true,
      data: { status: 'bind_required', bind_credential: 'cred-1', expires_in: 900 },
    });

    await act(async () => {
      root!.render(<WechatCallbackPage params={{ locale: 'en' }} />);
    });

    expect(getPendingWechatLogin()).toBeNull();
    expect(host?.querySelector('input[type="tel"]')).not.toBeNull();
  });
});
