import type {
  ActivateAgentResponse,
  ActiveAgentState,
  AgentChatResponse,
  AgentMessagesResponse,
  AgentSessionsListResponse,
  ApiResponse,
  ChatMessage,
  ChatNextAction,
  DeactivateAgentResponse,
  ExitAgentSessionResponse,
  NewAgentSessionOptions,
  OpenAgentSessionOptions,
} from '@/types';
import { parseAssistantEnvelope } from '@/lib/chat-envelope';
import {
  AGENT_REGISTRY,
  getAgentLabel,
} from '@/lib/agents/registry';
import { ENGLISH_TUTOR_AGENT_ID } from '@/lib/english-tutor-config';
import { apiRequest } from '@/lib/api-client';
import { getAuthToken } from '@/lib/auth';
import { ensureMasterSession } from '@/lib/master-session';
import { publishSessionNavInvalidate } from '@/lib/session-nav-invalidate';

const mockSessions = new Map<string, ActiveAgentState>();

function shouldUseMockFallback(error?: string): boolean {
  if (process.env.NEXT_PUBLIC_AGENT_API_MOCK === 'true') return true;
  if (!error) return false;
  return error.includes('404') || error.includes('Not Found');
}

function withSessionNavRefresh<T extends { success: boolean }>(res: T): T {
  if (res.success) publishSessionNavInvalidate();
  return res;
}

function getMockActive(): ActiveAgentState {
  const states = Array.from(mockSessions.values());
  for (let i = 0; i < states.length; i++) {
    const state = states[i];
    if (state.active_agent) return state;
  }
  return { active_agent: null, session_id: null };
}

function mockActivate(
  agentId: string,
  locale: string,
  triggerMessage?: string
): ActivateAgentResponse {
  const entry = AGENT_REGISTRY.find((a) => a.agentId === agentId);
  const name = entry ? getAgentLabel(entry, locale, 'name') : agentId;
  const hint = entry ? getAgentLabel(entry, locale, 'promptHint') : '';
  const greeting = triggerMessage
    ? `${name}: "${triggerMessage}" — ${hint}`
    : `${name} — ${hint}`;

  const sessionId = `mock_agent_${agentId}_${Date.now()}`;
  mockSessions.set(sessionId, {
    active_agent: agentId,
    session_id: sessionId,
    activated_at: new Date().toISOString(),
    context_module: agentId,
  });

  return { agent_id: agentId, session_id: sessionId, greeting };
}

function mockDeactivate(agentId: string, locale: string): DeactivateAgentResponse {
  mockSessions.forEach((state, key) => {
    if (state.active_agent === agentId) {
      mockSessions.delete(key);
    }
  });
  const entry = AGENT_REGISTRY.find((a) => a.agentId === agentId);
  const name = entry ? getAgentLabel(entry, locale, 'name') : agentId;
  return {
    deactivated_agent: agentId,
    return_message:
      locale === 'ru'
        ? `С возвращением в клинику! Сессия с ${name} завершена.`
        : `Welcome back to the clinic! Your session with ${name} is complete.`,
  };
}

export function clearMockAgentSessions(): void {
  mockSessions.clear();
}

export type ActivateAgentOptions = {
  master_session_id?: string;
  force_new_session?: boolean;
};

export async function getActiveAgent(): Promise<ApiResponse<ActiveAgentState>> {
  const res = await apiRequest<ActiveAgentState>('/api/v1/agents/active');
  if (res.success) return res;
  if (shouldUseMockFallback(res.error)) {
    return { success: true, data: getMockActive() };
  }
  return res;
}

export async function activateAgent(
  agentId: string,
  locale: string,
  handoffMessage?: string,
  options?: ActivateAgentOptions
): Promise<ApiResponse<ActivateAgentResponse>> {
  const masterSessionId =
    options?.master_session_id ??
    (getAuthToken() ? await ensureMasterSession() : undefined);

  const body: Record<string, string | boolean> = {};
  if (handoffMessage) body.handoff_message = handoffMessage;
  if (masterSessionId) body.master_session_id = masterSessionId;
  if (options?.force_new_session) body.force_new_session = true;

  const res = await apiRequest<ActivateAgentResponse>(
    `/api/v1/agents/${agentId}/activate`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  if (res.success) return res;

  const mockActive = getMockActive();
  const mockSimulateSwitch409 =
    process.env.NEXT_PUBLIC_AGENT_MOCK_SWITCH_409 === 'true';
  if (
    mockSimulateSwitch409 &&
    mockActive.active_agent &&
    mockActive.active_agent !== agentId &&
    shouldUseMockFallback(res.error)
  ) {
    return {
      success: false,
      error: `Return to clinic (${mockActive.active_agent}) before activating ${agentId}.`,
      errorCode: 'AGENT_SWITCH_REQUIRES_CLINIC',
    };
  }

  if (shouldUseMockFallback(res.error)) {
    return {
      success: true,
      data: {
        ...mockActivate(agentId, locale, handoffMessage),
        master_session_id: masterSessionId,
        resumed: false,
      },
    };
  }
  return res;
}

export async function deactivateAgent(
  agentId: string,
  locale: string
): Promise<ApiResponse<DeactivateAgentResponse>> {
  const res = await apiRequest<DeactivateAgentResponse>(
    `/api/v1/agents/${agentId}/deactivate`,
    { method: 'POST', body: '{}' }
  );
  if (res.success) return res;
  if (shouldUseMockFallback(res.error)) {
    return { success: true, data: mockDeactivate(agentId, locale) };
  }
  return res;
}

export async function sendAgentChat(
  agentId: string,
  message: string,
  sessionId?: string,
  options?: {
    actionMeta?: import('@/types/chat-envelope').UserMessageActionMeta;
  }
): Promise<ApiResponse<AgentChatResponse>> {
  const res = await apiRequest<AgentChatResponse>('/api/v1/agents/chat', {
    method: 'POST',
    body: JSON.stringify({
      agent_id: agentId,
      message,
      ...(sessionId ? { session_id: sessionId } : {}),
      ...(options?.actionMeta ? { meta: options.actionMeta } : {}),
    }),
  });
  if (res.success) return withSessionNavRefresh(res);
  if (shouldUseMockFallback(res.error)) {
    const entry = AGENT_REGISTRY.find((a) => a.agentId === agentId);
    const emoji = entry?.emoji ?? '🤖';

    return withSessionNavRefresh({
      success: true,
      data: {
        agent_id: agentId,
        message_id: `mock_${Date.now()}`,
        response: {
          text: `${emoji} (Mock) Received: "${message}"`,
        },
      },
    });
  }
  return res;
}

export async function fetchAgentSessions(
  agentId: string,
  limit = 20
): Promise<ApiResponse<AgentSessionsListResponse>> {
  const params = new URLSearchParams({ agent_id: agentId, limit: String(limit) });
  const res = await apiRequest<AgentSessionsListResponse>(
    `/api/v1/agents/sessions?${params}`
  );
  if (res.success) return res;
  if (shouldUseMockFallback(res.error)) {
    const active = getMockActive();
    const now = Date.now();
    const mockRows = [
      {
        session_id: active.session_id ?? `mock_sess_${now}`,
        agent_id: agentId,
        status: 'active' as const,
        pipeline_state: 'intake',
        title: 'Current session',
        updated_at: active.activated_at ?? new Date().toISOString(),
      },
      {
        session_id: `mock_sess_exited_${agentId}`,
        agent_id: agentId,
        status: 'exited' as const,
        pipeline_state: 'generated',
        title: 'Previous session (ended)',
        updated_at: new Date(now - 86400000 * 2).toISOString(),
      },
      {
        session_id: `mock_sess_archived_${agentId}`,
        agent_id: agentId,
        status: 'archived' as const,
        pipeline_state: 'generated',
        title: 'Archived session',
        updated_at: new Date(now - 86400000 * 14).toISOString(),
      },
    ];
    return { success: true, data: { sessions: mockRows } };
  }
  return res;
}

/** Cross-agent Current slots for Session Nav panel badges (P1). */
export async function fetchCurrentAgentSessions(): Promise<
  ApiResponse<AgentSessionsListResponse>
> {
  const res = await apiRequest<AgentSessionsListResponse>(
    '/api/v1/agents/sessions?status=current'
  );
  if (res.success) return res;
  if (shouldUseMockFallback(res.error)) {
    const now = Date.now();
    const seen = new Set<string>();
    const sessions: AgentSessionsListResponse['sessions'] = [];

    for (const state of Array.from(mockSessions.values())) {
      const agentId = state.active_agent;
      if (!agentId || seen.has(agentId)) continue;
      seen.add(agentId);
      const entry = AGENT_REGISTRY.find((a) => a.agentId === agentId);
      sessions.push({
        session_id: state.session_id ?? `mock_current_${agentId}`,
        agent_id: agentId,
        status: 'active',
        pipeline_state: null,
        title:
          agentId === ENGLISH_TUTOR_AGENT_ID
            ? 'English practice'
            : entry
              ? getAgentLabel(entry, 'en', 'name')
              : agentId,
        updated_at: state.activated_at ?? new Date(now).toISOString(),
      });
    }

    return { success: true, data: { sessions } };
  }
  return res;
}

export async function openAgentSession(
  agentId: string,
  locale: string,
  options?: OpenAgentSessionOptions
): Promise<ApiResponse<ActivateAgentResponse>> {
  const body: Record<string, string> = {};
  if (options?.master_session_id) body.master_session_id = options.master_session_id;
  if (options?.handoff_message) body.handoff_message = options.handoff_message;
  if (options?.space_id) body.space_id = options.space_id;

  const masterSessionId =
    options?.master_session_id ??
    (getAuthToken() ? await ensureMasterSession() : undefined);
  if (masterSessionId && !body.master_session_id) {
    body.master_session_id = masterSessionId;
  }

  const res = await apiRequest<ActivateAgentResponse>(
    `/api/v1/agents/${agentId}/sessions/open`,
    { method: 'POST', body: JSON.stringify(body) }
  );
  if (res.success) return withSessionNavRefresh(res);
  if (shouldUseMockFallback(res.error)) {
    return withSessionNavRefresh({
      success: true,
      data: {
        ...mockActivate(agentId, locale, options?.handoff_message),
        master_session_id: masterSessionId,
        resumed: true,
      },
    });
  }
  return res;
}

export async function newAgentSession(
  agentId: string,
  locale: string,
  options?: NewAgentSessionOptions
): Promise<ApiResponse<ActivateAgentResponse>> {
  const body: Record<string, string | boolean> = {};
  if (options?.confirm_abandon) body.confirm_abandon = true;
  if (options?.master_session_id) body.master_session_id = options.master_session_id;
  if (options?.handoff_message) body.handoff_message = options.handoff_message;

  const masterSessionId =
    options?.master_session_id ??
    (getAuthToken() ? await ensureMasterSession() : undefined);
  if (masterSessionId && !body.master_session_id) {
    body.master_session_id = masterSessionId;
  }

  const res = await apiRequest<ActivateAgentResponse>(
    `/api/v1/agents/${agentId}/sessions/new`,
    { method: 'POST', body: JSON.stringify(body) }
  );
  if (res.success) return withSessionNavRefresh(res);
  if (
    res.errorCode === 'SESSION_IN_PROGRESS' ||
    res.error?.includes('SESSION_IN_PROGRESS')
  ) {
    return res;
  }
  if (shouldUseMockFallback(res.error)) {
    mockSessions.forEach((state, key) => {
      if (state.active_agent === agentId) mockSessions.delete(key);
    });
    return withSessionNavRefresh({
      success: true,
      data: {
        ...mockActivate(agentId, locale, options?.handoff_message),
        master_session_id: masterSessionId,
        resumed: false,
      },
    });
  }
  return res;
}

export async function exitAgentSession(
  agentId: string,
  locale: string
): Promise<ApiResponse<ExitAgentSessionResponse>> {
  const res = await apiRequest<ExitAgentSessionResponse>(
    `/api/v1/agents/${agentId}/sessions/exit`,
    { method: 'POST', body: '{}' }
  );
  if (res.success) return withSessionNavRefresh(res);
  if (shouldUseMockFallback(res.error)) {
    const active = getMockActive();
    if (active.active_agent !== agentId) {
      return withSessionNavRefresh({
        success: true,
        data: {
          status: 'already_exited' as const,
          agent_id: agentId,
          session_id: null,
          deactivated_agent: agentId,
          return_message: '',
        },
      });
    }
    return withSessionNavRefresh({
      success: true,
      data: mockDeactivate(agentId, locale),
    });
  }
  return res;
}

export async function fetchAgentMessages(
  sessionId: string
): Promise<ApiResponse<AgentMessagesResponse>> {
  const res = await apiRequest<AgentMessagesResponse>(
    `/api/v1/agents/sessions/${sessionId}/messages`
  );
  if (res.success) return res;
  if (shouldUseMockFallback(res.error)) {
    return {
      success: true,
      data: { session_id: sessionId, agent_id: '', messages: [] },
    };
  }
  return res;
}

export function parseAgentReply(data: AgentChatResponse | undefined): {
  reply: string;
  nextActions: ChatNextAction[];
  workflow?: import('@/types/chat-envelope').AssistantWorkflow;
} {
  if (!data) return { reply: '', nextActions: [] };
  const envelope = parseAssistantEnvelope(data);
  return {
    reply: envelope.reply,
    nextActions: envelope.nextActions,
    workflow: envelope.workflow,
  };
}
