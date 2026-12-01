import { afterEach, describe, expect, it, vi } from 'vitest';

import { ENGLISH_TUTOR_AGENT_ID } from '@/lib/english-tutor-config';
import {
  isNavigationPending,
  normalizeNavigationHref,
  planNavigation,
} from '@/lib/agent-transition/navigation';
import type { AgentSurfaceId } from '@/lib/agent-transition/types';

const LOCALE = 'en';
// ❌ Former: also 'cv' and 'interview' (KAZI-1564 removed them).
const SURFACES: AgentSurfaceId[] = ['clinic', 'english'];

describe('planNavigation', () => {
  it('returns to clinic from the English surface', () => {
    const plan = planNavigation(LOCALE, 'english', null);
    expect(plan).toEqual({
      shouldNavigate: true,
      href: '/en/chat',
      targetSurface: 'clinic',
    });
  });

  it('does not navigate when already on clinic and target is null', () => {
    const plan = planNavigation(LOCALE, 'clinic', null);
    expect(plan.shouldNavigate).toBe(false);
    expect(plan.href).toBeNull();
    expect(plan.targetSurface).toBe('clinic');
  });

  it('does not navigate for same-surface hub agent', () => {
    expect(planNavigation(LOCALE, 'english', ENGLISH_TUTOR_AGENT_ID)).toMatchObject({
      shouldNavigate: false,
      href: null,
      targetSurface: 'english',
    });
  });

  it('navigates from clinic to the English Space for the English tutor', () => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true'); // KAZI-1171: English Space needs Spaces on
    expect(planNavigation(LOCALE, 'clinic', ENGLISH_TUTOR_AGENT_ID)).toEqual({
      shouldNavigate: true,
      href: '/en/spaces?template=ielts_prep', // KAZI-1171: English Space, not /english
      targetSurface: 'english',
    });
    vi.unstubAllEnvs();
  });

  it('routes a retired job / CV / interview agent to the clinic chat (KAZI-1564)', () => {
    for (const agentId of ['job_search', 'cv_builder', 'mock_interview']) {
      expect(planNavigation(LOCALE, 'english', agentId)).toEqual({
        shouldNavigate: true,
        href: '/en/chat',
        targetSurface: 'clinic',
      });
    }
  });

  it('covers all from-surface × to-null combinations', () => {
    for (const from of SURFACES) {
      const plan = planNavigation(LOCALE, from, null);
      expect(plan.targetSurface).toBe('clinic');
      expect(plan.shouldNavigate).toBe(from !== 'clinic');
    }
  });
});

describe('isNavigationPending', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns false when navigation is not required', () => {
    expect(
      isNavigationPending({
        shouldNavigate: false,
        href: null,
        targetSurface: 'clinic',
      })
    ).toBe(false);
  });

  it('compares pathname and query for navigation targets', () => {
    vi.stubGlobal('window', {
      location: { pathname: '/en/chat', search: '' },
    });
    expect(
      isNavigationPending({
        shouldNavigate: true,
        href: '/en/chat?session=1',
        targetSurface: 'clinic',
      })
    ).toBe(true);

    vi.stubGlobal('window', {
      location: { pathname: '/en/chat', search: '?session=1' },
    });
    expect(
      isNavigationPending({
        shouldNavigate: true,
        href: '/en/chat?session=1',
        targetSurface: 'clinic',
      })
    ).toBe(false);

    vi.stubGlobal('window', {
      location: { pathname: '/en/spaces', search: '' },
    });
    expect(
      isNavigationPending({
        shouldNavigate: true,
        href: '/en/spaces?template=ielts_prep',
        targetSurface: 'english',
      })
    ).toBe(true);

    vi.stubGlobal('window', {
      location: { pathname: '/en/spaces', search: '?template=ielts_prep' },
    });
    expect(
      isNavigationPending({
        shouldNavigate: true,
        href: '/en/spaces?template=ielts_prep',
        targetSurface: 'english',
      })
    ).toBe(false);
  });

  it('ignores UTM-style query noise on the current URL', () => {
    vi.stubGlobal('window', {
      location: {
        pathname: '/en/chat',
        search: '?utm_source=newsletter',
      },
    });
    expect(
      isNavigationPending({
        shouldNavigate: true,
        href: '/en/chat',
        targetSurface: 'clinic',
      })
    ).toBe(false);
    expect(normalizeNavigationHref('/en/chat?utm_campaign=x')).toBe('/en/chat');
  });
});
