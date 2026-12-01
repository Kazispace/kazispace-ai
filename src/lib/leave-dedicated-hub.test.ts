import { beforeEach, describe, expect, it, vi } from 'vitest';

const setActiveAgent = vi.fn();
const deactivateAgent = vi.fn();
let activeAgentId: string | null = 'cv_builder';

vi.mock('@/lib/agent-api', () => ({
  deactivateAgent: (...args: unknown[]) => deactivateAgent(...args),
}));

vi.mock('@/lib/store', () => ({
  useAgentStore: {
    getState: () => ({
      activeAgentId,
      setActiveAgent: (...args: unknown[]) => {
        setActiveAgent(...args);
        if (args[0] === null) activeAgentId = null;
        else if (typeof args[0] === 'string') activeAgentId = args[0];
      },
    }),
  },
}));

import { leaveDedicatedHubForClinic } from '@/lib/leave-dedicated-hub';
import { ENGLISH_TUTOR_AGENT_ID } from '@/lib/english-tutor-config';

/** A retired agent id an old session can still carry (KAZI-1564). */
const RETIRED_AGENT_ID = 'mock_interview';

describe('leaveDedicatedHubForClinic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeAgentId = ENGLISH_TUTOR_AGENT_ID;
  });

  it('clears local UI focus without calling deactivate (MA-10)', () => {
    leaveDedicatedHubForClinic();

    expect(setActiveAgent).toHaveBeenCalledWith(null, null);
    expect(deactivateAgent).not.toHaveBeenCalled();
  });

  it('is idempotent on repeated calls', () => {
    leaveDedicatedHubForClinic();
    leaveDedicatedHubForClinic();
    leaveDedicatedHubForClinic();

    expect(setActiveAgent).toHaveBeenCalledTimes(3);
    expect(setActiveAgent).toHaveBeenCalledWith(null, null);
    expect(deactivateAgent).not.toHaveBeenCalled();
  });

  it('clears an existing active agent in store', () => {
    expect(activeAgentId).toBe(ENGLISH_TUTOR_AGENT_ID);

    leaveDedicatedHubForClinic();

    expect(activeAgentId).toBeNull();
    expect(setActiveAgent).toHaveBeenCalledWith(null, null);
  });

  it('does not throw regardless of prior store state', () => {
    activeAgentId = null;
    expect(() => leaveDedicatedHubForClinic()).not.toThrow();

    activeAgentId = RETIRED_AGENT_ID;
    expect(() => leaveDedicatedHubForClinic()).not.toThrow();
    expect(setActiveAgent).toHaveBeenLastCalledWith(null, null);
  });
});
