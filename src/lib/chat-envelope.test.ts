import { describe, expect, it } from 'vitest';

import {
  buildAssistantMessageFields,
  envelopeToEscalation,
  handleAgentEnvelope,
} from '@/lib/handle-agent-envelope';
import { parseAssistantEnvelope } from '@/lib/chat-envelope';
import { resolveWorkflowFromMessages } from '@/lib/agent-sessions';

describe('parseAssistantEnvelope workflow', () => {
  it('parses workflow from assistant_response', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Question 2',
        workflow: {
          agent_id: 'mock_interview',
          pipeline_state: 'q2',
          progress_pct: 40,
          steps: [
            { id: 'prep', label: 'Prep', status: 'done' },
            { id: 'q_group', label: 'Questions', status: 'current', detail: '2/3' },
            { id: 'feedback', label: 'Feedback', status: 'pending' },
          ],
        },
      },
    });

    expect(parsed.workflow?.agent_id).toBe('mock_interview');
    expect(parsed.workflow?.progress_pct).toBe(40);
    expect(parsed.workflow?.steps[1]?.status).toBe('current');
  });

  it('parses citation_list custom_components (KAZI-223)', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Answer\n\n## 信息来源\n- [x](https://x.example)',
        custom_components: [
          {
            type: 'citation_list',
            items: [{ url: 'https://park.example', title: '官网' }],
          },
        ],
      },
    });
    expect(parsed.citations).toEqual([
      { url: 'https://park.example', title: '官网' },
    ]);
  });

  it('parses english_tutor custom_components alongside citations (KAZI-502)', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Writing feedback',
        meta: { confidence: 'low' },
        custom_components: [
          {
            type: 'citation_list',
            items: [{ url: 'https://example.com', title: 'Ref' }],
          },
          {
            type: 'writing_scorecard',
            overall: 6,
            dimensions: [{ key: 'grammar', score: 6, max: 9 }],
          },
          {
            type: 'essay_diff',
            original: 'I go school.',
            issues: [{ start: 2, end: 4, category: 'grammar', message: 'tense' }],
          },
        ],
      },
    });

    expect(parsed.citations).toHaveLength(1);
    expect(parsed.meta?.confidence).toBe('low');
    expect(parsed.customComponents?.map((item) => item.type)).toEqual([
      'writing_scorecard',
      'essay_diff',
    ]);
  });
});

describe('parseAssistantEnvelope next_actions and exit', () => {
  it('parses next_actions with extended CTA fields', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Done',
        next_actions: [
          {
            type: 'cv_builder',
            label: { en: 'Open CV Builder' },
            path: '/en/cv',
            job_id: 'job_1',
          },
        ],
      },
    });

    expect(parsed.nextActions).toHaveLength(1);
    expect(parsed.nextActions[0]?.type).toBe('cv_builder');
    expect(parsed.nextActions[0]?.path).toBe('/en/cv');
    expect(parsed.nextActions[0]?.job_id).toBe('job_1');
  });

  it('strips deprecated NL confirm CTAs (KAZI-418)', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Switch?',
        next_actions: [
          { type: 'confirm_abandon_activate', label: { zh: '确认切换' } },
          { type: 'cross_cap_soft', label: { zh: '确认' } },
          { type: 'cv_builder', label: { en: 'Open CV' } },
        ],
      },
    });

    expect(parsed.nextActions).toHaveLength(1);
    expect(parsed.nextActions[0]?.type).toBe('cv_builder');
  });

  it('parses next_actions with per-action meta (KAZI-400 #309)', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Done',
        next_actions: [
          {
            type: 'strategy_select',
            label: { zh: '精修' },
            payload: '__strategy:continue_current',
            meta: { rationale: '改动最小', recommended: true },
          },
        ],
      },
    });

    expect(parsed.nextActions[0]?.meta?.rationale).toBe('改动最小');
    expect(parsed.nextActions[0]?.meta?.recommended).toBe(true);
  });

  it('parses Path A exit fields', () => {
    const parsed = parseAssistantEnvelope({
      exited: true,
      exited_agent: 'mock_interview',
      exit_reason: 'escalated',
      suggested_next_steps: ['cv_builder'],
      assistant_response: { content: 'Switching to CV builder.' },
    });

    expect(parsed.exited).toBe(true);
    expect(parsed.exitedAgent).toBe('mock_interview');
    expect(parsed.exitReason).toBe('escalated');
    expect(parsed.suggestedNextSteps).toEqual(['cv_builder']);
  });

  it('falls back exitedAgent to top-level agent_id', () => {
    const parsed = parseAssistantEnvelope({
      exited: true,
      agent_id: 'mock_interview',
      suggested_next_steps: ['cv_builder'],
      assistant_response: { content: 'Switching.' },
    });

    expect(parsed.exitedAgent).toBe('mock_interview');
  });

  it('parses assistant_response.meta', () => {
    const parsed = parseAssistantEnvelope({
      assistant_response: {
        content: 'Session ended',
        meta: { interview_session_status: 'abandoned' },
      },
    });

    expect(parsed.meta?.interview_session_status).toBe('abandoned');
  });
});

describe('handleAgentEnvelope', () => {
  it('builds assistant fields and escalation from a unified response', () => {
    const result = handleAgentEnvelope({
      exited: true,
      exit_reason: 'escalated',
      suggested_next_steps: ['english_tutor'],
      assistant_response: {
        content: 'Let me open the English coach.',
        next_actions: [{ type: 'english_tutor', label: 'English Coach' }],
        workflow: {
          agent_id: 'english_tutor',
          pipeline_state: 'escalated',
          steps: [{ id: 'prep', status: 'done' }],
        },
      },
    });

    expect(result.assistant.content).toBe('Let me open the English coach.');
    expect(result.assistant.nextActions).toHaveLength(1);
    expect(result.assistant.workflow?.pipeline_state).toBe('escalated');
    expect(result.escalation?.targetAgentId).toBe('english_tutor');
  });

  // KAZI-1564: the job / CV / interview agents cannot be opened any more.
  it('does not escalate to a retired agent', () => {
    for (const agentId of ['cv_builder', 'job_search', 'mock_interview']) {
      const result = handleAgentEnvelope({
        exited: true,
        exit_reason: 'escalated',
        suggested_next_steps: [agentId],
        assistant_response: { content: 'Let me open the CV builder.' },
      });
      expect(result.assistant.content).toBe('Let me open the CV builder.');
      expect(result.escalation, agentId).toBeNull();
    }
  });

  it('returns null escalation when exited without suggested steps', () => {
    const result = handleAgentEnvelope({
      exited: true,
      assistant_response: { content: 'Bye' },
    });
    expect(result.escalation).toBeNull();
  });
});

describe('envelopeToEscalation', () => {
  it('ignores unknown agent ids in suggested_next_steps', () => {
    const envelope = parseAssistantEnvelope({
      exited: true,
      suggested_next_steps: ['unknown_agent'],
      assistant_response: { content: 'x' },
    });
    expect(envelopeToEscalation(envelope)).toBeNull();
  });
});

describe('resolveWorkflowFromMessages', () => {
  it('prefers the latest assistant message workflow', () => {
    const beWorkflow = {
      agent_id: 'cv_builder',
      pipeline_state: 'review',
      steps: [{ id: 'review', status: 'current' as const }],
    };
    const resolved = resolveWorkflowFromMessages(
      [
        { role: 'user' },
        { role: 'assistant', workflow: beWorkflow },
      ],
      () => ({ agent_id: 'cv_builder', pipeline_state: 'intake', steps: [] })
    );
    expect(resolved).toBe(beWorkflow);
  });
});

describe('buildAssistantMessageFields', () => {
  it('omits empty optional arrays', () => {
    const fields = buildAssistantMessageFields({
      reply: 'Hello',
      nextActions: [],
    });
    expect(fields.content).toBe('Hello');
    expect(fields.nextActions).toBeUndefined();
  });

  it('passes assistant turn meta (workflow_phase etc.)', () => {
    const fields = buildAssistantMessageFields({
      reply: 'Pick a strategy',
      nextActions: [
        {
          type: 'strategy_select',
          payload: '__strategy:continue_current',
          meta: { recommended: true, rationale: '改动最小' },
        },
      ],
      meta: {
        workflow_phase: 'intent_confirm',
        routing_mode: 'switch_in',
      },
    });
    expect(fields.nextActions?.[0]?.meta?.recommended).toBe(true);
    expect(fields.assistantMeta?.workflow_phase).toBe('intent_confirm');
    expect(fields.assistantMeta?.recommended_strategy_id).toBeUndefined();
  });
});
