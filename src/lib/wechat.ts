/**
 * KAZI-1626 (kazispace-design unified-user-system-v1.8.1 §7.1): WeChat QR sign-in.
 *
 * Only ever live on the cn-chengdu cluster (`https://api.kazispace.cn`) — never resolved by
 * phone (there is no phone yet at this point) and never left to the default host resolution,
 * which falls through to the international bootstrap host (`bot.kazispace.ai`, a different
 * cluster) when there is no session, no `phone` and no explicit `apiBase`. Every call below
 * pins `apiBase` to the cn-mainland row explicitly for that reason.
 *
 * `GET /auth/wechat/status` is un-gated by backend design so the frontend never has to read a
 * 404 as "off" — it is the one supported way to decide whether to show the WeChat entry at all.
 */
import { apiRequest, AUTH_TIMEOUT_MS } from './api-client';
import { clearAuthToken, setRegionAuthSession } from './auth';
import { mapUserFromApi } from './api-mappers';
import { CANONICAL_HOST } from './constants';
import { BUNDLED_DIRECTORY } from './region/directory';
import { buildSessionFromVerify } from './region/session';
import type { ApiResponse, OtpVerifyResponse } from '@/types';

/** The cn-mainland row's `api_base`, or `null` if the bundled directory ever lacks one. */
export function chinaApiBase(): string | null {
  return (
    BUNDLED_DIRECTORY.regions.find((r) => r.data_region === 'cn-mainland')?.api_base ?? null
  );
}

/**
 * The one domain WeChat Open Platform is configured to redirect back to — the same
 * `CANONICAL_HOST` `src/middleware.ts` redirects the apex to, re-exported under this
 * flow's own name rather than duplicated as a second literal. Anywhere else — the
 * international site, a preview deploy, `localhost` — this flow has nothing to open:
 * WeChat's own authorized-callback-domain check would refuse the redirect regardless of
 * what this client renders, so the entry must not be shown and the status probe must not
 * be called there either (KAZI-1626 R1-1).
 */
export const WECHAT_CALLBACK_HOST = CANONICAL_HOST;

/** `true` only when the current page is on {@link WECHAT_CALLBACK_HOST}. `false` on the server. */
export function isWechatCallbackHost(): boolean {
  return typeof window !== 'undefined' && window.location.host === WECHAT_CALLBACK_HOST;
}

function unavailable<T>(): ApiResponse<T> {
  return { success: false, error: 'WeChat login is not available', errorCode: 'WECHAT_UNAVAILABLE' };
}

const PENDING_KEY = 'kazi_pending_wechat_login';

export interface PendingWechatLogin {
  /** Must match the `state` WeChat echoes back on the callback (KAZI-1626 CSRF guard). */
  state: string;
  /** Never sent anywhere but `exchange` — its SHA-256 is what `start` saw. */
  verifier: string;
  /** The `?redirect=` the user had on `/login` before leaving for WeChat, if any. */
  redirect: string | null;
}

/** sessionStorage only — same rule as the OTP pending phone (KAZI-577 R1): never localStorage. */
export function setPendingWechatLogin(value: PendingWechatLogin): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
  } catch {
    // ignore quota / private mode
  }
}

export function getPendingWechatLogin(): PendingWechatLogin | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingWechatLogin>;
    if (typeof parsed.state !== 'string' || typeof parsed.verifier !== 'string') return null;
    return { state: parsed.state, verifier: parsed.verifier, redirect: parsed.redirect ?? null };
  } catch {
    return null;
  }
}

export function clearPendingWechatLogin(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // ignore
  }
}

/** A random verifier the client keeps to itself; only its SHA-256 (via {@link sha256Hex}) goes to `start`. */
export function createWechatVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

declare global {
  interface Window {
    WxLogin?: new (options: Record<string, unknown>) => void;
  }
}

const WX_LOGIN_SCRIPT_SRC = 'https://res.wx.qq.com/connect/zh_CN/htmledition/js/wxLogin.js';

let scriptLoadPromise: Promise<void> | null = null;

/** Loads WeChat Open Platform's own QR widget once; it renders and polls the QR itself. */
export function loadWxLoginScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.WxLogin) return Promise.resolve();
  if (scriptLoadPromise) return scriptLoadPromise;
  scriptLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = WX_LOGIN_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load WeChat login script'));
    };
    document.head.appendChild(script);
  });
  return scriptLoadPromise;
}

export type WechatPrewarmResult =
  | { success: true; state: string; appid: string; verifier: string }
  | { success: false; errorCode?: string };

/** Mirrors the backend's `STATE_TTL_SECONDS` (auth_wechat.py) -- a prewarmed `state` older than
 * this would fail at the callback (`INVALID_STATE`) exactly like an expired, non-prewarmed one. */
const WECHAT_STATE_TTL_MS = 10 * 60 * 1000;
/** Stop reusing a prewarmed `state` this far before it actually expires. A click isn't the end
 * of this `state`'s use -- the visitor still has to pick up their phone, scan, and confirm in
 * WeChat, so a margin just long enough for the click itself (R2 review, KAZI-1672) would still
 * let a scan started near the edge expire mid-attempt. Two minutes covers that. */
const PREWARM_REUSE_MARGIN_MS = 2 * 60 * 1000;

let prewarmPromise: Promise<WechatPrewarmResult> | null = null;
/** Epoch ms the currently cached `prewarmPromise`'s `state` was minted, once known. `null` while
 * a prewarm is still in flight, or after any failure (nothing usable to time out). */
let prewarmMintedAt: number | null = null;

async function runWechatPrewarm(): Promise<WechatPrewarmResult> {
  const verifier = createWechatVerifier();
  const verifierHash = await sha256Hex(verifier);
  const [startOutcome, scriptOutcome] = await Promise.allSettled([
    startWechatLogin(verifierHash),
    loadWxLoginScript(),
  ]);
  if (startOutcome.status === 'rejected') {
    // Nothing usable was minted -- clear the cache immediately so the very next call (e.g. the
    // click this background prewarm was meant to serve) tries again instead of replaying this
    // same failure (KAZI-1672 R1-3).
    prewarmPromise = null;
    return { success: false };
  }
  const result = startOutcome.value;
  if (!result.success || !result.data) {
    prewarmPromise = null;
    return { success: false, errorCode: result.errorCode };
  }
  if (scriptOutcome.status === 'rejected') {
    // The `state` itself is real and still good, but without the widget script there is
    // nothing to render it with -- rather than cache a one-time `state` behind a permanently
    // failed promise (which a 2nd call could never recover), drop it too: `start` is cheap
    // enough to call again, and simplicity here beats salvaging one DB row.
    prewarmPromise = null;
    return { success: false, errorCode: result.errorCode };
  }
  prewarmMintedAt = Date.now();
  return { success: true, state: result.data.state, appid: result.data.appid, verifier };
}

/**
 * KAZI-1672 (issue 4): runs `start` and the WeChat script load in parallel, triggered by an
 * intent signal on the WeChat entry (hover, focus, or touchstart -- see page.tsx) rather than
 * merely the entry existing, so this does not turn every login-page view into a write on the
 * mainland China service (KAZI-1635 tracks the backend-side rate limit/cleanup for `start`,
 * still To Do; this keeps the frontend from relying on it being done first). `WechatQrPanel`
 * also calls this on mount as the final consumer -- normally it is already settled by then, so
 * the QR paints immediately instead of waiting on two sequential network calls after the click.
 *
 * Single-flight: a second call while one is in flight reuses the same promise. Once resolved,
 * a successful `state` is reused only while it is fresh -- `state` is good for 10 minutes
 * (kazispace-ui sign-in.md Flow B step 1); a call that lands after the visitor hovered or
 * focused the entry and then left the page alone for a long time before clicking discards the
 * stale attempt and starts over, the same as an ordinary non-prewarmed click would. A failed
 * attempt is never reused (see runWechatPrewarm): the cache is cleared as soon as the failure
 * is known, not on some later explicit reset.
 */
export function prewarmWechatQr(): Promise<WechatPrewarmResult> {
  if (prewarmPromise && prewarmMintedAt !== null) {
    const age = Date.now() - prewarmMintedAt;
    if (age >= WECHAT_STATE_TTL_MS - PREWARM_REUSE_MARGIN_MS) {
      prewarmPromise = null;
      prewarmMintedAt = null;
    }
  }
  if (!prewarmPromise) {
    prewarmPromise = runWechatPrewarm();
  }
  return prewarmPromise;
}

/** Test hook / explicit reset: drop whatever is cached so the next call starts fresh. */
export function resetWechatPrewarm(): void {
  prewarmPromise = null;
  prewarmMintedAt = null;
}

export interface WechatStatus {
  enabled: boolean;
}

/** Never throws, never surfaces a network error to the caller: "unknown" and "off" render the same (no button). */
export async function getWechatStatus(): Promise<WechatStatus> {
  const apiBase = chinaApiBase();
  if (!apiBase) return { enabled: false };
  const res = await apiRequest<WechatStatus>('/api/v1/auth/wechat/status', { apiBase });
  return res.success && res.data?.enabled === true ? { enabled: true } : { enabled: false };
}

export interface WechatStartResult {
  state: string;
  appid: string;
  scope: string;
  expires_in: number;
}

export async function startWechatLogin(verifierHash: string): Promise<ApiResponse<WechatStartResult>> {
  const apiBase = chinaApiBase();
  if (!apiBase) return unavailable();
  return apiRequest<WechatStartResult>('/api/v1/auth/wechat/start', {
    method: 'POST',
    body: JSON.stringify({ verifier_hash: verifierHash }),
    apiBase,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/**
 * Builds the region session from a backend login payload shaped like `/auth/otp/verify`'s
 * (`_issue_login` in `auth_wechat.py` reuses that exact shape) and persists it — mirrors
 * `verifyOtp` in `api-client.ts`. Returns `null` (and clears any half-written session) when the
 * payload is not a usable login.
 */
function buildAndPersistLoginSession(
  raw: Record<string, unknown>,
  pinnedBase: string
): OtpVerifyResponse | null {
  const token = raw.access_token;
  if (typeof token !== 'string' || !token) return null;

  // Token was issued by the pinned WeChat host (cn-mainland) — session home MUST stay
  // there, same rule as verifyOtp's own pinnedBase handling in api-client.ts. Do not let
  // a differing BE home_api_base move the session elsewhere; only adopt BE's data_region
  // when it actually matches the pinned host's own directory row.
  const row = BUNDLED_DIRECTORY.regions.find((r) => r.api_base === pinnedBase);
  const beRegion = typeof raw.data_region === 'string' ? raw.data_region : null;
  const dataRegion = beRegion && row && beRegion === row.data_region ? beRegion : row?.data_region ?? 'cn-mainland';

  const session = buildSessionFromVerify({
    token,
    home_api_base: pinnedBase,
    data_region: dataRegion,
    directory_version: typeof raw.directory_version === 'number' ? raw.directory_version : undefined,
    fallbackHome: { api_base: pinnedBase, data_region: 'cn-mainland' },
  });
  if (!session) {
    clearAuthToken();
    return null;
  }
  setRegionAuthSession(session);

  return {
    success: true,
    token,
    user: mapUserFromApi((raw.user ?? {}) as Record<string, unknown>),
    home_api_base: session.home_api_base,
    data_region: session.data_region,
    directory_version: session.directory_version,
  };
}

export type WechatExchangeResult =
  | ({ status: 'login' } & OtpVerifyResponse)
  | { status: 'bind_required'; bind_credential: string; expires_in: number };

export async function exchangeWechatCode(input: {
  code: string;
  state: string;
  verifier: string;
  source_code?: string;
}): Promise<ApiResponse<WechatExchangeResult>> {
  const apiBase = chinaApiBase();
  if (!apiBase) return unavailable();

  const res = await apiRequest<Record<string, unknown>>('/api/v1/auth/wechat/exchange', {
    method: 'POST',
    body: JSON.stringify(input),
    apiBase,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
  if (!res.success || !res.data) {
    return { success: false, error: res.error, errorCode: res.errorCode, status: res.status, errorDetail: res.errorDetail };
  }

  const raw = res.data;
  if (raw.status === 'bind_required') {
    const credential = raw.bind_credential;
    const expiresIn = raw.expires_in;
    if (typeof credential !== 'string' || typeof expiresIn !== 'number') {
      return { success: false, error: 'Invalid WeChat exchange response' };
    }
    return { success: true, data: { status: 'bind_required', bind_credential: credential, expires_in: expiresIn } };
  }

  const session = buildAndPersistLoginSession(raw, apiBase);
  if (!session) return { success: false, error: 'Invalid WeChat login response' };
  return { success: true, data: { status: 'login', ...session } };
}

export interface WechatBindPhoneRequestResult {
  status: string;
  retry_after_seconds: number;
  otp_request_id: number | string;
  _mock_code?: string;
}

export async function requestWechatBindPhoneOtp(input: {
  bind_credential: string;
  phone: string;
}): Promise<ApiResponse<WechatBindPhoneRequestResult>> {
  const apiBase = chinaApiBase();
  if (!apiBase) return unavailable();
  return apiRequest<WechatBindPhoneRequestResult>('/api/v1/auth/wechat/bind-phone/request', {
    method: 'POST',
    body: JSON.stringify(input),
    apiBase,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

export async function confirmWechatBindPhone(input: {
  bind_credential: string;
  phone: string;
  otp_code: string;
  otp_request_id?: number | string;
}): Promise<ApiResponse<OtpVerifyResponse>> {
  const apiBase = chinaApiBase();
  if (!apiBase) return unavailable();

  const res = await apiRequest<Record<string, unknown>>('/api/v1/auth/wechat/bind-phone/confirm', {
    method: 'POST',
    body: JSON.stringify(input),
    apiBase,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
  if (!res.success || !res.data) {
    return { success: false, error: res.error, errorCode: res.errorCode, status: res.status, errorDetail: res.errorDetail };
  }
  const session = buildAndPersistLoginSession(res.data, apiBase);
  if (!session) return { success: false, error: 'Invalid WeChat login response' };
  return { success: true, data: session };
}
