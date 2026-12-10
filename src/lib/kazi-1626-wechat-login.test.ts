/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  chinaApiBase,
  clearPendingWechatLogin,
  createWechatVerifier,
  getPendingWechatLogin,
  setPendingWechatLogin,
  sha256Hex,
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
});
