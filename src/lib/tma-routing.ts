import { isListedAgent } from '@/lib/agents/registry';
import { topLevelHref } from '@/lib/top-level-nav';
import { STORAGE_KEYS } from './constants';
import { resolveStartParam } from './telegram';

/** TMA SDD §3.3: start_param ≤ 64 chars; cap stored ids defensively */
const MAX_TMA_PARAM_ID_LEN = 64;

function clampId(value: string, label: string): string {
  if (value.length <= MAX_TMA_PARAM_ID_LEN) return value;
  if (typeof console !== 'undefined') {
    console.warn(`[tma-routing] ${label} truncated to ${MAX_TMA_PARAM_ID_LEN} chars`);
  }
  return value.slice(0, MAX_TMA_PARAM_ID_LEN);
}

export type TmaPendingAction =
  | { type: 'activate_agent'; agentId: string }
  | { type: 'clinic' }
  | { type: 'restore' }
  | { type: 'subscription' }
  | { type: 'profile' }
  /** KAZI-1564: a retired job / CV / interview start param; it opens Exam. */
  | { type: 'exam' };

/** Start params of the retired job / CV / interview pages (`job_<id>`, `cv_job_<id>`, …). */
const RETIRED_START_PARAMS: ReadonlySet<string> = new Set(['jobs', 'cv', 'interview']);
const RETIRED_START_PARAM_PREFIXES: readonly string[] = ['job_', 'cv_job_', 'interview_job_'];

/** Routes that clinic-shell must handle after landing on /chat. */
export function shouldPersistTmaAction(action: TmaPendingAction): boolean {
  return action.type === 'activate_agent' || action.type === 'clinic';
}

export function routeForTmaAction(locale: string, action: TmaPendingAction): string {
  switch (action.type) {
    case 'subscription':
      return `/${locale}/subscription`;
    case 'profile':
      return `/${locale}/profile`;
    case 'exam':
      return topLevelHref(locale, 'exam');
    case 'activate_agent':
    case 'clinic':
    case 'restore':
    default:
      return `/${locale}/chat`;
  }
}

export function parseStartParam(startParam: string | null | undefined): TmaPendingAction {
  if (!startParam) return { type: 'restore' };

  const param =
    startParam.length > MAX_TMA_PARAM_ID_LEN
      ? startParam.slice(0, MAX_TMA_PARAM_ID_LEN)
      : startParam;

  if (param === 'clinic') {
    return { type: 'clinic' };
  }

  if (param === 'profile') {
    return { type: 'profile' };
  }

  // KAZI-1564: job search, CVs and mock interviews are gone; their old links open Exam.
  if (RETIRED_START_PARAMS.has(param) || RETIRED_START_PARAM_PREFIXES.some((p) => param.startsWith(p))) {
    return { type: 'exam' };
  }

  if (param.startsWith('agent_')) {
    const agentId = clampId(param.slice('agent_'.length), 'agentId');
    // A retired job / CV / interview agent cannot be opened any more (KAZI-1564).
    if (!isListedAgent(agentId)) return { type: 'exam' };
    return { type: 'activate_agent', agentId };
  }

  if (param === 'billing_pro') {
    return { type: 'subscription' };
  }

  return { type: 'restore' };
}

export function setPendingTmaAction(action: TmaPendingAction): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEYS.TMA_PENDING_ACTION, JSON.stringify(action));
  } catch {
    // QuotaExceeded or disabled storage — non-fatal; routing falls back to restore
  }
}

export function clearPendingTmaAction(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(STORAGE_KEYS.TMA_PENDING_ACTION);
}

export function consumePendingTmaAction(): TmaPendingAction | null {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem(STORAGE_KEYS.TMA_PENDING_ACTION);
  if (!raw) return null;
  sessionStorage.removeItem(STORAGE_KEYS.TMA_PENDING_ACTION);
  try {
    return JSON.parse(raw) as TmaPendingAction;
  } catch {
    return null;
  }
}

export function captureStartParamFromContext(search?: string): TmaPendingAction {
  const startParam = resolveStartParam(search);
  const action = parseStartParam(startParam);
  if (shouldPersistTmaAction(action)) {
    setPendingTmaAction(action);
  } else {
    clearPendingTmaAction();
  }
  return action;
}
