'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuthReady } from '@/hooks/use-auth-ready';
import { AUTH_SESSION_CLEARED_EVENT } from '@/lib/auth-session-events';
import {
  funListeningAccessOf,
  getFunListeningHome,
  isFunListeningOff,
  type FunListeningAccess,
} from '@/lib/fun-listening/api';
import { isFunListeningLocale } from '@/lib/fun-listening/routes';
import type { ApiResponse } from '@/types';
import type { FunListeningHome } from '@/types/fun-listening';

export interface ListeningHomeState {
  /** null while `GET home` is on its way (or before sign-in is known). */
  access: FunListeningAccess | null;
  home: FunListeningHome | null;
  /** True for the `404` with no code: switched off (the international site then opens Radio). */
  off: boolean;
  /** The server's text for `fl_age_required`, shown as it is. */
  message: string | null;
  retry: () => void;
}

/**
 * `GET home`, once when Listening opens (easy-listening.md, Data). Switching between Listening's tabs changes
 * the address, so the answer is kept for the page's life while it is `200`; any other answer is asked again
 * next time (after buying a plan, the tabs open). The app language decides first: not Chinese or English ⇒
 * `off` with no request (Who sees it).
 */
let cached: { response: ApiResponse<FunListeningHome>; at: number } | null = null;
const CACHE_MS = 5 * 60 * 1000;

/** For tests and for Me's clear row: forget the kept answer. */
export function forgetListeningHome(): void {
  cached = null;
}

// Signing out forgets the answer: the next account on this page must not see the previous one's tabs,
// plan line, age message or default level.
if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_SESSION_CLEARED_EVENT, forgetListeningHome);
}

function stateOf(res: ApiResponse<FunListeningHome>, retry: () => void): ListeningHomeState {
  const access = funListeningAccessOf(res);
  return {
    access,
    home: access === 'open' ? res.data ?? null : null,
    off: isFunListeningOff(res),
    message: access === 'age' ? res.error ?? null : null,
    retry,
  };
}

export function useListeningHome(locale: string): ListeningHomeState {
  const { ready, authenticated } = useAuthReady();
  const offered = isFunListeningLocale(locale);
  const [tick, setTick] = useState(0);
  const retry = useCallback(() => {
    cached = null;
    setTick((n) => n + 1);
  }, []);
  const [state, setState] = useState<ListeningHomeState>(() =>
    cached && Date.now() - cached.at < CACHE_MS ? stateOf(cached.response, retry) : { access: null, home: null, off: false, message: null, retry }
  );

  useEffect(() => {
    if (!offered) {
      setState({ access: 'off', home: null, off: false, message: null, retry });
      return;
    }
    if (!ready || !authenticated) return;
    if (cached && Date.now() - cached.at < CACHE_MS) {
      setState(stateOf(cached.response, retry));
      return;
    }
    let live = true;
    setState({ access: null, home: null, off: false, message: null, retry });
    void getFunListeningHome().then((res) => {
      if (!live) return;
      if (res.success) cached = { response: res, at: Date.now() };
      setState(stateOf(res, retry));
    });
    return () => {
      live = false;
    };
  }, [offered, ready, authenticated, tick, retry]);

  return state;
}
