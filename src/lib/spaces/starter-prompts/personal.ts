/**
 * Personal starter examples (KAZI-1774; client contract 2.23.0, `GET /api/v1/me/starters`).
 *
 * Spec: kazispace-ui `docs/patterns/starter-prompts.md` "Personal examples" (+ its "Data") and
 * `docs/components/composer.md` "Suggestion".
 *
 * - One read when the conversation opens. The strip waits at most `PERSONAL_WAIT_MS` for it; after that
 *   the static examples show and stay until the conversation is opened again (never swapped mid-view).
 * - `source: none` / an error / a timeout ⇒ static examples, exactly as before. `reason` is for logs only.
 * - No retry: the request is aborted once the choice is made or the conversation closes.
 */
import { useEffect, useRef, useState } from 'react';

import { apiRequest } from '@/lib/api-client';

export interface PersonalStarterItem {
  /** Full request: sent on tap, and the composer's grey suggestion (first item). */
  text: string;
  /** Short label shown on the example. */
  short: string;
}

export interface ChatStartersOut {
  source: 'personal' | 'none';
  reason?: string | null;
  items: PersonalStarterItem[];
}

/** How long the examples strip waits for the personal set before settling on the static one. */
export const PERSONAL_WAIT_MS = 600;

export function startersPath(spaceId: string | null, locale: string): string {
  const q = new URLSearchParams();
  if (spaceId) q.set('space_id', spaceId);
  q.set('locale', locale);
  return `/api/v1/me/starters?${q.toString()}`;
}

/** Only a `personal` answer with well-formed items counts; anything else is the static fallback. */
export function personalItemsFrom(body: ChatStartersOut | undefined | null): PersonalStarterItem[] | null {
  if (!body || body.source !== 'personal' || !Array.isArray(body.items)) return null;
  const items = body.items.filter(
    (it) =>
      it != null &&
      typeof it.text === 'string' &&
      it.text.trim() !== '' &&
      typeof it.short === 'string' &&
      it.short.trim() !== ''
  );
  return items.length > 0 ? items : null;
}

export type PersonalStartersState =
  | { status: 'waiting' }
  /** Settled: `items` null ⇒ static examples. */
  | { status: 'settled'; items: PersonalStarterItem[] | null };

/**
 * Reads the personal set once per (spaceId, locale) while `enabled`.
 * `spaceId` null = the main chat. Disabled ⇒ settles at once on the static set.
 */
export function usePersonalStarters(
  spaceId: string | null,
  locale: string,
  enabled: boolean,
  fetcher: (path: string, signal: AbortSignal) => Promise<ChatStartersOut | null> = defaultFetcher
): PersonalStartersState {
  const [state, setState] = useState<PersonalStartersState>(
    enabled ? { status: 'waiting' } : { status: 'settled', items: null }
  );
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'settled', items: null });
      return;
    }
    setState({ status: 'waiting' });
    const ctrl = new AbortController();
    let settled = false;
    const settle = (items: PersonalStarterItem[] | null) => {
      if (settled) return;
      settled = true;
      setState({ status: 'settled', items });
      ctrl.abort();
    };
    const timer = setTimeout(() => settle(null), PERSONAL_WAIT_MS);
    fetcherRef
      .current(startersPath(spaceId, locale), ctrl.signal)
      .then((body) => settle(personalItemsFrom(body)))
      .catch(() => settle(null));
    return () => {
      clearTimeout(timer);
      settled = true;
      ctrl.abort();
    };
  }, [spaceId, locale, enabled]);

  return state;
}

async function defaultFetcher(path: string, signal: AbortSignal): Promise<ChatStartersOut | null> {
  const res = await apiRequest<ChatStartersOut>(path, { signal, timeoutMs: PERSONAL_WAIT_MS });
  return res.success && res.data ? res.data : null;
}
