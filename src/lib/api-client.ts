import { getAuthToken, getDeviceId, clearAuthToken, setRegionAuthSession } from './auth';
import { getActiveLanguagePreference } from './locale';
import { mapUserFromApi } from './api-mappers';
import type { NativeLanguage } from './native-language';
import { parseAssistantEnvelope } from './chat-envelope';
import { isReferralDismissed } from './referral-dismiss';
import {
  extractSpaceNudge,
  isSpaceNudgeDismissed,
  type SpaceNudgePayload,
} from './spaces/space-nudge';
import { isSpacesEnabled } from './spaces/constants';
import { isPlaceholderReply, resolveSpaceTurnReply } from './spaces/turn';
import {
  buildChatHistoryQuery,
  windowedHistoryQuery,
} from '@/lib/chat/history-window';
import { extractAssistantMessageId } from './clinic/message-feedback';
import { getTmaClientHeaders } from './telegram';
import { parseRetryAfterSeconds } from './retry-after';
import { assertOtpAttempt, createOtpAttempt, type OtpAttempt } from './region/otp-attempt';
import {
  BUNDLED_DIRECTORY,
  bootstrapBase,
  ensureDirectoryLoaded,
  findRowByApiBase,
  resolveHome,
} from './region/directory';
import { buildSessionFromVerify } from './region/session';
import {
  RegionAccountFetchError,
  regionAwareApiClient,
} from './region/client';
import type {
  AccountSummary,
  OrderListResponse,
  OrderOut,
  PlansResponse,
} from '@/lib/billing/checkout';
import type { LedgerResponse } from '@/lib/billing/ledger';
import type {
  ApiResponse,
  OtpRequestResponse,
  OtpVerifyResponse,
  User,
  ChatMessage,
  CreditBalance,
  BillingSummary,
  CurrentPlan,
  ChatNextAction,
  TelegramWebappResponse,
} from '@/types';

export type ApiRequestOptions = RequestInit & {
  /** Explicit Language Preference for headers; avoids SSR defaulting to `ru`. */
  locale?: string;
  /** Pre-login OTP routing by phone (KAZI-533). */
  phone?: string;
  /** Pin to allowlisted pre-auth host (OtpAttempt). */
  apiBase?: string;
  /** Force bootstrap host (health / public). */
  bootstrap?: boolean;
  /** Require region session (account-scoped). */
  requireSession?: boolean;
  /**
   * Give up after this long (KAZI-1245 login speed-up). Reads default to
   * GET_TIMEOUT_MS; writes have none unless set, since some (AI replies) are slow.
   */
  timeoutMs?: number;
};

/** A read that has not answered in this long is treated as a network error. */
export const GET_TIMEOUT_MS = 20_000;
/** Reads are tried once more after a network error or timeout, after this pause. */
export const GET_RETRY_DELAY_MS = 1_000;

function timeoutSignal(ms: number | undefined): AbortSignal | undefined {
  if (!ms || typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') {
    return undefined;
  }
  return AbortSignal.timeout(ms);
}

export type OtpRequestResult = ApiResponse<OtpRequestResponse> & {
  attempt?: OtpAttempt;
};

export async function apiRequest<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<ApiResponse<T>> {
  const {
    locale: localeOverride,
    phone,
    apiBase,
    bootstrap,
    requireSession,
    timeoutMs,
    ...fetchOptions
  } = options;
  const deviceId = getDeviceId();
  const method = (fetchOptions.method ?? 'GET').toUpperCase();
  const isRead = method === 'GET';

  const isFormData =
    typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'X-Device-ID': deviceId,
  };

  if (fetchOptions.headers) {
    Object.assign(headers, fetchOptions.headers as Record<string, string>);
  }

  Object.assign(headers, getTmaClientHeaders());

  const languagePreference =
    localeOverride ??
    getActiveLanguagePreference(
      typeof window !== 'undefined' ? window.location.pathname : undefined
    );
  headers['Accept-Language'] = languagePreference;
  // TODO(KAZI-74): remove X-Locale after backend reads X-Language-Preference only
  headers['X-Language-Preference'] = languagePreference;
  headers['X-Locale'] = languagePreference;

  // How many times fetch() was called: a failure after two calls was already retried here.
  let fetchCalls = 0;
  try {
    // A stalled request must not keep a spinner going for minutes: reads time out and
    // get one more try; writes are never retried (an OTP request must not send twice).
    const attempts = isRead ? 2 : 1;
    let response: Response | undefined;
    for (let attempt = 1; ; attempt++) {
      fetchCalls = attempt;
      try {
        response = await regionAwareApiClient.fetch(endpoint, {
          ...fetchOptions,
          signal: fetchOptions.signal ?? timeoutSignal(timeoutMs ?? (isRead ? GET_TIMEOUT_MS : undefined)),
          headers,
          phone,
          apiBase,
          bootstrap,
          requireSession:
            requireSession ??
            (!phone && !apiBase && !bootstrap && Boolean(getAuthToken())),
        });
        break;
      } catch (err) {
        if (err instanceof RegionAccountFetchError || fetchOptions.signal?.aborted || attempt >= attempts) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, GET_RETRY_DELAY_MS));
      }
    }

    if (response.status === 401) {
      clearAuthToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kazi:session-expired'));
      }
      return { success: false, error: 'Session expired', status: 401 };
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const detail = errorData.detail;
      const detailMessage =
        typeof detail === 'object' && detail !== null
          ? (detail as { message?: string; error_code?: string }).message ??
            (detail as { error_code?: string }).error_code
          : typeof detail === 'string'
            ? detail
            : undefined;
      const errorCode =
        (typeof detail === 'object' && detail !== null
          ? (detail as { error_code?: string }).error_code
          : undefined) ??
        errorData.error_code ??
        (typeof errorData.error === 'string' ? errorData.error : undefined);
      const retryAfter = parseRetryAfterSeconds(
        response.headers.get('Retry-After')
      );

      // T12 — region-local 404: do not probe the other cluster.
      const regionMissingAccount =
        response.status === 404 &&
        (errorCode === 'USER_NOT_FOUND' ||
          errorCode === 'ACCOUNT_NOT_FOUND' ||
          errorCode === 'NOT_FOUND' ||
          /no account|没有账号|not found/i.test(String(detailMessage ?? '')));

      return {
        success: false,
        error: regionMissingAccount
          ? '此区域没有账号'
          : detailMessage ||
            errorData.message ||
            errorData.error ||
            errorData.error_code ||
            `HTTP ${response.status}`,
        errorCode: regionMissingAccount
          ? 'REGION_ACCOUNT_NOT_FOUND'
          : errorCode,
        status: response.status,
        ...(typeof detail === 'object' && detail !== null && !Array.isArray(detail)
          ? { errorDetail: detail as Record<string, unknown> }
          : {}),
        ...(retryAfter != null ? { retryAfter } : {}),
      };
    }

    if (response.status === 204) {
      return { success: true, data: undefined as T };
    }
    const data = await response.json();
    return { success: true, data: data as T };
  } catch (err) {
    if (err instanceof RegionAccountFetchError) {
      clearAuthToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kazi:session-expired'));
      }
      return {
        success: false,
        error: err.message,
        errorCode: err.code,
      };
    }
    // A thrown fetch() failure (no HTTP response at all) surfaces here as a
    // raw browser exception -- `err.message` is literally "Failed to fetch"
    // in Chromium, "Load failed" in Safari, etc. Callers that don't check
    // `errorCode` and just render `error` directly (several do) were
    // showing that verbatim to users. `errorCode: 'NETWORK_ERROR'` already
    // lets callers translate properly; keep the fallback text generic too,
    // not the engine-specific exception string.
    // A body that fails to parse (or times out mid-body) after one fetch() lands here too,
    // tried only once: `retried` tells a caller with its own retry (KAZIOP-53) the two apart.
    return {
      success: false,
      error: 'Network error',
      errorCode: 'NETWORK_ERROR',
      ...(fetchCalls > 1 ? { retried: true } : {}),
    };
  }
}

/** Sending or checking a code: give up after this long instead of spinning on. */
export const AUTH_TIMEOUT_MS = 20_000;

/** True when the bundled directory alone already routes this number to an advertised host. */
export function bundledDirectoryAdvertisesHome(phone: string): boolean {
  const home = resolveHome(phone);
  return BUNDLED_DIRECTORY.regions.some(
    (r) => r.api_base === home.api_base && r.public_status === 'advertised' && r.phone_prefixes.some((p) => phone.startsWith(p))
  );
}

export async function requestOtp(phone: string): Promise<OtpRequestResult> {
  // The public directory (on the US bootstrap host) can only change which hosts are
  // advertised. When the bundled directory already advertises this number's home
  // (+86 → China, +7 / +998 → international), waiting for it costs up to 1.5 s and,
  // from China, usually the full 1.5 s, for nothing (KAZI-1245 login speed-up).
  // Otherwise keep the bounded wait so first-click OTP is deterministic.
  if (!bundledDirectoryAdvertisesHome(phone)) {
    await Promise.race([
      ensureDirectoryLoaded(),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  } else {
    void ensureDirectoryLoaded();
  }

  const apiBase = regionAwareApiClient.selectLiveApiBase(phone);
  const attempt = createOtpAttempt({
    phone,
    api_base: apiBase,
    directory_version: BUNDLED_DIRECTORY.directory_version,
  });
  if (!attempt) {
    return {
      success: false,
      error: 'Unable to resolve OTP region host',
      errorCode: 'UNKNOWN_API_BASE',
    };
  }

  const res = await apiRequest<OtpRequestResponse>('/api/v1/auth/otp/request', {
    method: 'POST',
    body: JSON.stringify({ phone }),
    apiBase: attempt.api_base,
    timeoutMs: AUTH_TIMEOUT_MS,
  });

  return { ...res, attempt: res.success ? attempt : undefined };
}

export async function verifyOtp(
  phone: string,
  code: string,
  attempt?: OtpAttempt | null
): Promise<ApiResponse<OtpVerifyResponse>> {
  let pinned: OtpAttempt;
  try {
    pinned = assertOtpAttempt(attempt, phone);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Invalid OTP attempt',
      errorCode: 'INVALID_OTP_ATTEMPT',
    };
  }

  const res = await apiRequest<Record<string, unknown>>(
    '/api/v1/auth/otp/verify',
    {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
      apiBase: pinned.api_base,
      timeoutMs: AUTH_TIMEOUT_MS,
    }
  );

  if (!res.success || !res.data) {
    return {
      success: false,
      error: res.error,
      errorCode: res.errorCode,
      status: res.status,
    };
  }

  const raw = res.data;
  const token = (raw.access_token ?? raw.token) as string | undefined;
  if (!token) {
    return { success: false, error: 'Invalid login response' };
  }

  // Token was issued by the pinned OTP host — session home MUST stay there.
  // Do not jump to BE home_api_base / resolveHome when it differs (issuer mismatch).
  // Advertise-driven cutover happens on the *next* OTP attempt via selectLiveApiBase.
  const pinnedBase = pinned.api_base;
  const row = findRowByApiBase(pinnedBase);
  const beRegion =
    raw.data_region === 'cn-mainland' || raw.data_region === 'global'
      ? raw.data_region
      : null;
  const dataRegion =
    beRegion && row && beRegion === row.data_region
      ? beRegion
      : row?.data_region ?? 'global';

  const session = buildSessionFromVerify({
    token,
    home_api_base: pinnedBase,
    data_region: dataRegion,
    directory_version:
      typeof raw.directory_version === 'number'
        ? raw.directory_version
        : pinned.directory_version,
    fallbackHome: {
      api_base: pinnedBase,
      data_region: row?.data_region ?? 'global',
    },
  });

  if (!session) {
    clearAuthToken();
    return {
      success: false,
      error: 'Invalid region session from login response',
      errorCode: 'INVALID_REGION_SESSION',
    };
  }

  // Persist before any follow-up account call (getMe).
  setRegionAuthSession(session);

  const userRaw = (raw.user ?? {}) as Record<string, unknown>;
  return {
    success: true,
    data: {
      success: true,
      token,
      user: mapUserFromApi(userRaw),
      home_api_base: session.home_api_base,
      data_region: session.data_region,
      directory_version: session.directory_version,
    },
  };
}

export async function getMe(): Promise<ApiResponse<User>> {
  const res = await apiRequest<Record<string, unknown>>('/api/v1/me');
  if (!res.success || !res.data) {
    // Keep why it failed: a network error must not be read as an invalid session.
    return { success: false, error: res.error, errorCode: res.errorCode, status: res.status };
  }
  return { success: true, data: mapUserFromApi(res.data) };
}

export interface PatchMeBody {
  primary_country?: string | null;
  primary_locale?: string | null;
  career_goal?: string | null;
  target_role?: string | null;
  english_level?: string | null;
  /** `null` clears it (Not set). */
  native_language?: NativeLanguage | null;
  weekly_hours_budget?: number | null;
  current_status?: string | null;
  education_text?: string | null;
  experience_text?: string | null;
  /** KAZI-1436: `"YYYY-MM"`; the backend refuses `null` (it cannot go back to not filled in). */
  birth_year_month?: string;
  /** KAZI-1436: the browser's IANA zone, sent with the birth year-month (§5.1.1 ⑧). */
  time_zone?: string;
  /** KAZI-1691: merged server-side; needs `preferences_updated_at` (409 PREFERENCES_CONFLICT when stale). */
  preferences?: {
    search?: { deep?: boolean; answer_language?: 'en' | 'zh' };
    /** KAZI-1779: the starting point picked before the first practice (kazispace-ui Exam 0.26). */
    english?: {
      start_level?: 'beginner' | 'basic' | 'fluent' | 'skip';
      /** KAZI-1841: one exam id from `english_exams` (Exam "First visit · Welcome"). */
      target_exam?: string;
    };
  };
  preferences_updated_at?: string;
}

export async function patchMe(body: PatchMeBody): Promise<ApiResponse<User>> {
  const res = await apiRequest<Record<string, unknown>>('/api/v1/me', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  if (!res.success || !res.data) {
    // KAZI-1691: keep the 409 body — it carries the current `preferences_updated_at`.
    return {
      success: false,
      error: res.error,
      errorCode: res.errorCode,
      status: res.status,
      ...(res.errorDetail ? { errorDetail: res.errorDetail } : {}),
    };
  }
  return { success: true, data: mapUserFromApi(res.data) };
}

export async function authTelegramWebapp(
  initData: string
): Promise<ApiResponse<TelegramWebappResponse>> {
  // TMA stays on intl this ticket (webhook on intl) — bootstrap host.
  // Ignore BE home_api_base if it differs; TMA→CN needs a separate Story.
  const res = await apiRequest<TelegramWebappResponse>(
    '/api/v1/auth/telegram-miniapp',
    {
      method: 'POST',
      body: JSON.stringify({ init_data: initData }),
      bootstrap: true,
    }
  );

  if (!res.success || !res.data?.access_token) {
    return res;
  }

  const liveBase = bootstrapBase();
  const row = findRowByApiBase(liveBase);
  const session = buildSessionFromVerify({
    token: res.data.access_token,
    home_api_base: liveBase,
    data_region: row?.data_region ?? 'global',
    directory_version: BUNDLED_DIRECTORY.directory_version,
    fallbackHome: {
      api_base: liveBase,
      data_region: row?.data_region ?? 'global',
    },
  });

  if (!session) {
    clearAuthToken();
    return {
      success: false,
      error: 'Invalid region session from Telegram auth',
      errorCode: 'INVALID_REGION_SESSION',
    };
  }

  setRegionAuthSession(session);
  return res;
}

export interface ClinicChatResponse {
  reply?: string;
  response?: {
    text?: string;
    next_actions?: ChatNextAction[];
  };
  assistant_response?: {
    content?: string;
    next_actions?: ChatNextAction[];
  };
  message_id?: string;
  messageId?: string;
  /** KAZI-254 — persisted assistant row id for feedback attribution. */
  assistant_message_id?: string;
  routing?: Record<string, unknown>;
  intent?: string;
  referral_agent_id?: string;
  referral_reason?: string;
  referral?: { agent_id?: string; reason?: string };
  routed_to_agent?: boolean;
  agent_id?: string;
  session_id?: string;
}

export async function sendChatMessage(
  sessionId: string,
  text: string,
  locale?: string,
  options?: {
    routingMode?: 'clinic';
    routingVersion?: number;
    /** INV-P2 — abandon Current interactive before Clinic NL activates another. */
    confirmAbandon?: boolean;
    /** Payload-based next_action transport (KAZI-469). */
    actionMeta?: import('@/types/chat-envelope').UserMessageActionMeta;
  }
): Promise<ApiResponse<ClinicChatResponse>> {
  // API v2.10.6: routing.mode applies to POST /chat/messages (Clinic) only.
  // Hub expert chat uses POST /agents/chat with agent_id in the body — no routing.mode.
  const languagePreference =
    locale ??
    getActiveLanguagePreference(
      typeof window !== 'undefined' ? window.location.pathname : undefined
    );
  const headers: Record<string, string> = {};
  if (options?.routingVersion != null) {
    headers['X-Kazi-Routing-Version'] = String(options.routingVersion);
  }
  return apiRequest<ClinicChatResponse>('/api/v1/chat/messages', {
    method: 'POST',
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    body: JSON.stringify({
      session_id: sessionId,
      content: text,
      // TODO(KAZI-74): remove locale after backend reads language_preference only
      locale: languagePreference,
      language_preference: languagePreference,
      ...(options?.routingMode
        ? { routing: { mode: options.routingMode } }
        : {}),
      ...(options?.confirmAbandon ? { confirm_abandon: true } : {}),
      ...(options?.actionMeta ? { meta: options.actionMeta } : {}),
    }),
  });
}

export async function fetchChatHistory(
  sessionId: string,
  options?: {
    signal?: AbortSignal;
    limit?: number;
    fields?: 'full' | 'ids';
    ids?: string;
    before?: string;
  }
): Promise<ApiResponse<{ messages: ChatMessage[] } | ChatMessage[]>> {
  const query = windowedHistoryQuery({
    limit: options?.limit,
    fields: options?.fields,
    ids: options?.ids,
    before: options?.before,
  });
  return apiRequest(
    `/api/v1/chat/sessions/${sessionId}/messages${buildChatHistoryQuery(query)}`,
    { signal: options?.signal }
  );
}

/** @deprecated Use getBillingSummary */
export async function getCreditBalance(): Promise<ApiResponse<CreditBalance>> {
  const res = await getBillingSummary();
  if (!res.success || !res.data) {
    return { success: false, error: res.error };
  }
  const balance = res.data.credits?.balance ?? 0;
  return {
    success: true,
    data: { cvCredits: balance, interviewCredits: 0 },
  };
}

export async function getBillingSummary(): Promise<ApiResponse<BillingSummary>> {
  return apiRequest<BillingSummary>('/api/v1/billing/summary');
}

export async function getCurrentPlan(): Promise<ApiResponse<CurrentPlan>> {
  return apiRequest<CurrentPlan>('/api/v1/plans/current');
}

/** Ledger — falls back to empty when endpoint unavailable */
/**
 * One page of the credit history (KAZI-1768; contract 2.21.0). `tz` is the device's IANA zone; a name the server
 * does not know is a 422, and then the page is asked for once more without it (the server then uses UTC).
 */
export async function getLedgerPage(opts: {
  tz?: string;
  before?: string | null;
}): Promise<ApiResponse<LedgerResponse>> {
  const ask = (tz?: string) => {
    const q = new URLSearchParams();
    if (tz) q.set('tz', tz);
    if (opts.before) q.set('before', opts.before);
    const qs = q.toString();
    return apiRequest<LedgerResponse>(`/api/v1/billing/ledger${qs ? `?${qs}` : ''}`);
  };
  const res = await ask(opts.tz);
  if (!res.success && res.status === 422 && opts.tz) return ask(undefined);
  return res;
}

// ── Plans, orders and payments (KAZI-1650; client API contract 2.7.0) ─────────────────────────

export async function getPlans(): Promise<ApiResponse<PlansResponse>> {
  return apiRequest<PlansResponse>('/api/v1/billing/plans');
}

/** The account block of the plan page: balance, current subscription, a paid next period. */
export async function getAccountSummary(): Promise<ApiResponse<AccountSummary>> {
  return apiRequest<AccountSummary>('/api/v1/billing/summary');
}

/**
 * Create an order. Never retried (a write), and the caller disables its button while this is in flight, so a double
 * tap makes one order; the server returns the open order for the same plan and method rather than a second one.
 */
export async function createOrder(planId: string, providerId: string): Promise<ApiResponse<OrderOut>> {
  return apiRequest<OrderOut>('/api/v1/billing/orders', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId, provider_id: providerId }),
  });
}

export async function getOrder(orderId: string): Promise<ApiResponse<OrderOut>> {
  return apiRequest<OrderOut>(`/api/v1/billing/orders/${encodeURIComponent(orderId)}`);
}

/** Close an unpaid order so its QR code can no longer be paid. A paid or expired order comes back as it is. */
export async function cancelOrder(orderId: string): Promise<ApiResponse<OrderOut>> {
  return apiRequest<OrderOut>(`/api/v1/billing/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
  });
}

export async function listOrders(before?: string | null): Promise<ApiResponse<OrderListResponse>> {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiRequest<OrderListResponse>(`/api/v1/billing/orders${query}`);
}

/** Extract clinic/agent reply fields; `reply` may be empty — callers must validate. */
export function parseClinicReply(data: ClinicChatResponse | undefined): {
  reply: string;
  intent?: string;
  referral?: { agentId: string; reason: string };
  spaceNudge?: SpaceNudgePayload;
  nextActions: ChatNextAction[];
  citations?: import('@/lib/clinic/citation-list').CitationItem[];
  capabilityId?: import('@/lib/clinic/search-capability').SearchCapabilityId;
  playbookId?: string | null;
  assistantMeta?: Record<string, unknown>;
  customComponents?: import('@/types/english-tutor-envelope').EnglishTutorEnvelopeComponent[];
  routedToAgent?: { agentId: string; sessionId?: string };
  assistantMessageId?: string;
} {
  if (!data) {
    return { reply: '', nextActions: [] };
  }

  const envelope = parseAssistantEnvelope(data);

  let reply = envelope.reply.trim();
  if (isPlaceholderReply(reply)) {
    reply = resolveSpaceTurnReply(data);
  }

  let referralAgentId =
    data.referral_agent_id ?? data.referral?.agent_id;
  let referralReason = data.referral_reason ?? data.referral?.reason ?? '';

  if (!referralAgentId && data.intent?.startsWith('REFERRAL_')) {
    referralAgentId = data.intent.replace(/^REFERRAL_/, '');
  }

  const referral =
    referralAgentId && !isReferralDismissed(referralAgentId)
      ? { agentId: referralAgentId, reason: referralReason }
      : undefined;

  const routedToAgent =
    data.routed_to_agent && data.agent_id
      ? {
          agentId: data.agent_id,
          sessionId:
            typeof data.session_id === 'string' ? data.session_id : undefined,
        }
      : undefined;

  let spaceNudge: SpaceNudgePayload | undefined;
  if (isSpacesEnabled()) {
    const extracted = extractSpaceNudge(data, getActiveLanguagePreference());
    if (extracted && !isSpaceNudgeDismissed(extracted.templateId)) {
      spaceNudge = extracted;
    }
  }

  const assistantMessageId = extractAssistantMessageId(data);

  return {
    reply,
    intent: data.intent ?? envelope.intent,
    referral,
    ...(spaceNudge ? { spaceNudge } : {}),
    nextActions: envelope.nextActions,
    ...(envelope.citations?.length ? { citations: envelope.citations } : {}),
    ...(envelope.capabilityId ? { capabilityId: envelope.capabilityId } : {}),
    ...(envelope.playbookId !== undefined
      ? { playbookId: envelope.playbookId }
      : {}),
    ...(envelope.meta && Object.keys(envelope.meta).length > 0
      ? { assistantMeta: envelope.meta }
      : {}),
    ...(envelope.customComponents && envelope.customComponents.length > 0
      ? { customComponents: envelope.customComponents }
      : {}),
    routedToAgent,
    ...(assistantMessageId ? { assistantMessageId } : {}),
  };
}
