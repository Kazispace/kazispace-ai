import { beforeEach, describe, expect, it, vi } from 'vitest';

const openAgentSession = vi.fn();
const setAgentSession = vi.fn();
const publishActiveAgentSync = vi.fn();

vi.mock('@/lib/agent-api', () => ({
  openAgentSession: (...args: unknown[]) => openAgentSession(...args),
}));

vi.mock('@/lib/active-agent-sync', () => ({
  publishActiveAgentSync: (...args: unknown[]) => publishActiveAgentSync(...args),
}));

vi.mock('@/lib/store', () => ({
  useAgentStore: {
    getState: () => ({ setAgentSession }),
  },
}));

import { openHubAgentSession } from '@/lib/hub-agent-open';
import { ENGLISH_TUTOR_AGENT_ID } from '@/lib/english-tutor-config';

describe('openHubAgentSession (MA-07)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls sessions/open and updates per-agent store', async () => {
    openAgentSession.mockResolvedValue({
      success: true,
      data: {
        agent_id: ENGLISH_TUTOR_AGENT_ID,
        session_id: 'sess_et_1',
        greeting: 'Hi',
        resumed: true,
      },
    });

    const result = await openHubAgentSession(ENGLISH_TUTOR_AGENT_ID, 'en');

    expect(openAgentSession).toHaveBeenCalledWith(ENGLISH_TUTOR_AGENT_ID, 'en', undefined);
    expect(setAgentSession).toHaveBeenCalledWith(ENGLISH_TUTOR_AGENT_ID, 'sess_et_1');
    expect(publishActiveAgentSync).toHaveBeenCalledWith({
      type: 'activated',
      agentId: ENGLISH_TUTOR_AGENT_ID,
      sessionId: 'sess_et_1',
    });
    expect(result).toEqual({
      ok: true,
      sessionId: 'sess_et_1',
      resumed: true,
      greeting: 'Hi',
    });
  });

  it('returns error when open fails', async () => {
    openAgentSession.mockResolvedValue({
      success: false,
      error: 'Server error',
      errorCode: 'INTERNAL',
    });

    const result = await openHubAgentSession(ENGLISH_TUTOR_AGENT_ID, 'en');

    expect(result).toEqual({
      ok: false,
      error: 'Server error',
      errorCode: 'INTERNAL',
    });
    expect(setAgentSession).not.toHaveBeenCalled();
  });
});
