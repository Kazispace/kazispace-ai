/**
 * Template-internal rendering surfaces (ADR-006).
 *
 * The English tutor has no page of its own (KAZI-1171, Owen 2026-10-26: `/english`
 * is gone). Its surface is the user's English Space: `/spaces?template=ielts_prep`
 * opens the latest one or creates it.
 *
 * ❌ Former: a `cv` surface (the CV rail in the chat) and an `interview` surface (the
 * `/interview` Hub page). ✅ KAZI-1564: both are gone with job search, CVs and mock interviews.
 */
import { buildClinicChatHref } from '@/lib/clinic-entry';
import { ENGLISH_TUTOR_AGENT_ID } from '@/lib/english-tutor-config';
import { englishSpaceHref } from '@/lib/spaces/routes';
import type { AgentSurfaceId } from '@/lib/agent-transition/types';

const HUB_AGENT_TO_SURFACE: Record<string, AgentSurfaceId> = {
  [ENGLISH_TUTOR_AGENT_ID]: 'english',
};

/** SSOT list of agents with dedicated Hub surfaces (chat-first entry). */
export const DEDICATED_HUB_AGENT_IDS = Object.freeze(
  Object.keys(HUB_AGENT_TO_SURFACE)
) as readonly string[];

const SURFACE_TO_HUB_AGENT: Partial<Record<AgentSurfaceId, string>> = {
  english: ENGLISH_TUTOR_AGENT_ID,
};

const SURFACE_PATH: Record<AgentSurfaceId, (locale: string) => string> = {
  clinic: (locale) => buildClinicChatHref(locale),
  english: (locale) => englishSpaceHref(locale),
};

const PATH_SEGMENT_TO_SURFACE: Record<string, AgentSurfaceId> = {
  chat: 'clinic',
};

export function isDedicatedHubAgent(agentId: string): boolean {
  return agentId in HUB_AGENT_TO_SURFACE;
}

export function resolveSurfaceForAgent(agentId: string): AgentSurfaceId {
  return HUB_AGENT_TO_SURFACE[agentId] ?? 'clinic';
}

export function getSurfacePath(locale: string, surfaceId: AgentSurfaceId): string {
  return SURFACE_PATH[surfaceId](locale);
}

export function getAgentHubPath(locale: string, agentId: string): string | null {
  const surface = HUB_AGENT_TO_SURFACE[agentId];
  return surface ? getSurfacePath(locale, surface) : null;
}

export function resolveSurfaceFromPathname(pathname: string): AgentSurfaceId {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length < 2) return 'clinic';
  return PATH_SEGMENT_TO_SURFACE[segments[1]] ?? 'clinic';
}

export function getDedicatedHubAgentFromPathname(pathname: string): string | null {
  const surface = resolveSurfaceFromPathname(pathname);
  return SURFACE_TO_HUB_AGENT[surface] ?? null;
}
