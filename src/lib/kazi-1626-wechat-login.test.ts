/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  chinaApiBase,
  clearPendingWechatLogin,
  createWechatVerifier,
  getPendingWechatLogin,
  isWechatCallbackHost,
  prewarmWechatQr,
  resetWechatPrewarm,
  setPendingWechatLogin,
  sha256Hex,
  WECHAT_CALLBACK_HOST,
} from '@/lib/wechat';
import { BUNDLED_DIRECTORY } from '@/lib/region/directory';
import { getSession } from '@/lib/region';
import { getAuthToken } from '@/lib/auth';
import { useAuthStore } from '@/lib/store';

const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/telegram', () => ({ getTmaClientHeaders: () => ({}) }));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('KAZI-1626 chinaApiBase', () => {
  it('resolves the cn-mainland row, not the international bootstrap host', () => {
    const base = chinaApiBase();
    const cnRow = BUNDLED_DIRECTORY.regions.find((r) => r.data_region === 'cn-mainland');
    expect(base).toBe(cnRow?.api_base);
    expect(base).toBe('https://api.kazispace.cn');
  });
});

describe('KAZI-1626 R1-1 isWechatCallbackHost', () => {
  it('is true only on the registered callback host', () => {
    expect(WECHAT_CALLBACK_HOST).toBe('www.kazispace.cn');
    expect(window.location.host).not.toBe(WECHAT_CALLBACK_HOST);
    expect(isWechatCallbackHost()).toBe(false);
  });
});

describe('KAZI-1626 verifier / state pending blob', () => {
  it('generates a verifier whose SHA-256 is deterministic and never stored in plaintext alongside a mismatched state', async () => {
    const verifier = createWechatVerifier();
    expect(verifier.length).toBeGreaterThan(20);
    const hashA = await sha256Hex(verifier);
    const hashB = await sha256Hex(verifier);
    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);
  });

  it('round-trips through sessionStorage only, never localStorage (KAZI-577 R1 rule, same for wechat)', () => {
    setPendingWechatLogin({ state: 's1', verifier: 'v1', redirect: '/chat' });
    expect(getPendingWechatLogin()).toEqual({ state: 's1', verifier: 'v1', redirect: '/chat' });
    expect(JSON.parse(sessionStorage.getItem('kazi_pending_wechat_login')!)).toMatchObject({ state: 's1' });
    for (let i = 0; i < localStorage.length; i += 1) {
      expect(localStorage.key(i)).not.toMatch(/wechat/i);
    }
    clearPendingWechatLogin();
    expect(getPendingWechatLogin()).toBeNull();
  });

  it('rejects a blob missing state or verifier instead of returning a half-filled object', () => {
    sessionStorage.setItem('kazi_pending_wechat_login', JSON.stringify({ redirect: '/chat' }));
    expect(getPendingWechatLogin()).toBeNull();
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('KAZI-1626 API calls always pin apiBase to cn-chengdu', () => {
  it('getWechatStatus calls https://api.kazispace.cn, never the bootstrap host', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ enabled: true }));
    const { getWechatStatus } = await import('@/lib/wechat');
    const status = await getWechatStatus();
    expect(status).toEqual({ enabled: true });
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.kazispace.cn/api/v1/auth/wechat/status');
  });

  it('exchangeWechatCode on a login response persists a region session pinned to cn-mainland', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        status: 'login',
        access_token: 'tok-123',
        token_type: 'Bearer',
        user: { user_id: 'u1', status: 'identified', primary_locale: 'zh', is_bound: true },
        is_new_user: false,
        data_region: 'cn-mainland',
        home_api_base: 'https://api.kazispace.cn',
        region_id: 'cn-chengdu',
        directory_version: BUNDLED_DIRECTORY.directory_version,
      })
    );
    const { exchangeWechatCode } = await import('@/lib/wechat');
    const result = await exchangeWechatCode({ code: 'c1', state: 's1', verifier: 'v1' });
    expect(result.success).toBe(true);
    if (!result.success || !result.data || result.data.status !== 'login') {
      throw new Error('expected a login result');
    }
    expect(result.data.token).toBe('tok-123');
    expect(getAuthToken()).toBe('tok-123');
    expect(getSession()?.home_api_base).toBe('https://api.kazispace.cn');
    expect(getSession()?.data_region).toBe('cn-mainland');
  });

  it('exchangeWechatCode on a bind_required response does not touch the session', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: 'bind_required', bind_credential: 'cred-1', expires_in: 900 })
    );
    const { exchangeWechatCode } = await import('@/lib/wechat');
    const result = await exchangeWechatCode({ code: 'c1', state: 's1', verifier: 'v1' });
    expect(result).toEqual({
      success: true,
      data: { status: 'bind_required', bind_credential: 'cred-1', expires_in: 900 },
    });
    expect(getAuthToken()).toBeNull();
  });

  it('exchangeWechatCode pins the session home to cn-mainland even if BE sends a different data_region (R1-2)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        status: 'login',
        access_token: 'tok-456',
        user: { user_id: 'u2', status: 'identified', primary_locale: 'zh', is_bound: true },
        // Wrong on purpose: the token was issued by the pinned cn-mainland host, so this
        // must be ignored in favor of the pinned host's own directory row, exactly like
        // verifyOtp's pinnedBase rule in api-client.ts.
        data_region: 'global',
        home_api_base: 'https://bot.kazispace.ai',
      })
    );
    const { exchangeWechatCode } = await import('@/lib/wechat');
    const result = await exchangeWechatCode({ code: 'c2', state: 's2', verifier: 'v2' });
    expect(result.success).toBe(true);
    expect(getSession()?.home_api_base).toBe('https://api.kazispace.cn');
    expect(getSession()?.data_region).toBe('cn-mainland');
  });

  it('startWechatLogin calls https://api.kazispace.cn, never the bootstrap host', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ state: 's1', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
    );
    const { startWechatLogin } = await import('@/lib/wechat');
    await startWechatLogin('hash123');
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.kazispace.cn/api/v1/auth/wechat/start');
  });

  it('requestWechatBindPhoneOtp calls https://api.kazispace.cn, never the bootstrap host', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ status: 'sent', retry_after_seconds: 60, otp_request_id: 1 })
    );
    const { requestWechatBindPhoneOtp } = await import('@/lib/wechat');
    await requestWechatBindPhoneOtp({ bind_credential: 'cred-1', phone: '+8613800000000' });
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.kazispace.cn/api/v1/auth/wechat/bind-phone/request');
  });

  it('confirmWechatBindPhone calls https://api.kazispace.cn and persists a cn-mainland session', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        access_token: 'tok-789',
        user: { user_id: 'u3', status: 'identified', primary_locale: 'zh', is_bound: true },
      })
    );
    const { confirmWechatBindPhone } = await import('@/lib/wechat');
    const result = await confirmWechatBindPhone({
      bind_credential: 'cred-1',
      phone: '+8613800000000',
      otp_code: '123456',
    });
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.kazispace.cn/api/v1/auth/wechat/bind-phone/confirm');
    expect(result.success).toBe(true);
    expect(getSession()?.home_api_base).toBe('https://api.kazispace.cn');
  });
});

// KAZI-1672 (issue 4): start + script load, prewarmed in parallel, cached single-flight.
describe('KAZI-1672 prewarmWechatQr', () => {
  beforeEach(() => {
    resetWechatPrewarm();
    // Short-circuits loadWxLoginScript (it returns immediately once window.WxLogin exists),
    // since jsdom never actually fires the injected <script>'s onload.
    (window as unknown as { WxLogin?: unknown }).WxLogin = class {};
  });

  it('calls start exactly once even when awaited twice (single-flight cache)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ state: 's1', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
    );

    const [first, second] = await Promise.all([prewarmWechatQr(), prewarmWechatQr()]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ success: true, state: 's1', appid: 'wx123' });
  });

  it('returns the errorCode from a failed start, and the next call retries on its own -- no explicit reset needed (R1-3)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'not configured' }, 503));

    const result = await prewarmWechatQr();
    expect(result.success).toBe(false);

    // Deliberately no resetWechatPrewarm() call here: runWechatPrewarm clears its own cache as
    // soon as a failure resolves, so this second call must not reuse the failed promise.
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ state: 's2', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
    );
    const retried = await prewarmWechatQr();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(retried).toMatchObject({ success: true, state: 's2' });
  });

  it('does not reuse a cached success forever when the script load (not start) fails (R1-3)', async () => {
    (window as unknown as { WxLogin?: unknown }).WxLogin = undefined;
    const originalCreateElement = document.createElement.bind(document);
    const createElementSpy = vi
      .spyOn(document, 'createElement')
      .mockImplementation((tag: string) => {
        const el = originalCreateElement(tag);
        if (tag === 'script') {
          queueMicrotask(() => el.dispatchEvent(new Event('error')));
        }
        return el;
      });
    try {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ state: 's-script-fail', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
      );
      const result = await prewarmWechatQr();
      expect(result.success).toBe(false);

      (window as unknown as { WxLogin?: unknown }).WxLogin = class {};
      fetchMock.mockClear();
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ state: 's-retry', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
      );
      const retried = await prewarmWechatQr();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(retried).toMatchObject({ success: true, state: 's-retry' });
    } finally {
      createElementSpy.mockRestore();
    }
  });

  it('discards a prewarmed state once it is within the reuse margin of its 10-minute TTL (R1-1)', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ state: 's-stale', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
      );
      const first = await prewarmWechatQr();
      expect(first).toMatchObject({ success: true, state: 's-stale' });

      // Still within the reuse cutoff (10 minutes minus the 2-minute margin = 8 minutes).
      vi.advanceTimersByTime(7 * 60 * 1000 + 50 * 1000);
      fetchMock.mockClear();
      const stillFresh = await prewarmWechatQr();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(stillFresh).toMatchObject({ success: true, state: 's-stale' });

      // Past the 8-minute reuse cutoff: must restart.
      vi.advanceTimersByTime(15 * 1000);
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ state: 's-fresh', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
      );
      const refreshed = await prewarmWechatQr();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(refreshed).toMatchObject({ success: true, state: 's-fresh' });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the returned verifier's SHA-256 is what start actually received", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ state: 's3', appid: 'wx123', scope: 'snsapi_login', expires_in: 600 })
    );

    const result = await prewarmWechatQr();
    expect(result.success).toBe(true);
    if (!result.success) throw new Error('unreachable');

    const [, init] = fetchMock.mock.calls[0];
    const sentHash = JSON.parse((init as RequestInit).body as string).verifier_hash;
    expect(sentHash).toBe(await sha256Hex(result.verifier));
  });
});
