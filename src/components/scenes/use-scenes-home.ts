'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { getScenarioHome, scenesAccessOf, sendScenarioEnd, type ScenesAccess } from '@/lib/scenario/api';
import type { ScenarioHome } from '@/types/scenario';

export const SCENES_HOME_KEY = ['scenario-home'] as const;

export interface ScenesHomeState {
  access: ScenesAccess;
  home: ScenarioHome | null;
}

async function fetchScenesHome(): Promise<ScenesHomeState> {
  const res = await getScenarioHome();
  const access = scenesAccessOf(res);
  return { access, home: res.success && res.data ? res.data : null };
}

/** Scenes left open that this visit has already ended: `POST end` goes once, whichever screen saw it first. */
const endedThisVisit = new Set<string>();

/** Tests only: start a new visit. */
export function resetScenesVisit(): void {
  endedThisVisit.clear();
}

/**
 * `GET scenario/home`, read fresh on each screen that shows it (scenario-english.md, The scene list), plus the
 * one-time end of a scene left open: a scene left by a closed tab is ended here, not resumed.
 *
 * `enabled` is false for an interface that is not Chinese, and until the session is known: the app does not
 * ask the server at all then (Who sees it).
 */
export function useScenesHome(enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: SCENES_HOME_KEY, queryFn: fetchScenesHome, staleTime: 0, retry: false, enabled });
  const home = query.data?.home ?? null;
  const access: ScenesAccess | null = query.data?.access ?? (query.isError ? 'error' : null);

  const openId = home?.open_session_id ?? null;
  useEffect(() => {
    if (openId && !endedThisVisit.has(openId)) {
      endedThisVisit.add(openId);
      sendScenarioEnd(openId, 'user_end');
    }
  }, [openId]);

  const reload = () => void queryClient.invalidateQueries({ queryKey: SCENES_HOME_KEY });
  const setHome = (next: ScenarioHome) =>
    queryClient.setQueryData<ScenesHomeState>(SCENES_HOME_KEY, { access: scenesAccessOfHome(next), home: next });
  return { home, access, reload, setHome };
}

function scenesAccessOfHome(home: ScenarioHome): ScenesAccess {
  const a = home.availability;
  return a.asr && a.tts && a.llm ? 'shown' : 'unavailable';
}
