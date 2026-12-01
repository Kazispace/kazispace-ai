import { describe, expect, it } from 'vitest';

import {
  buildSessionNavRows,
  buildSessionViewRows,
  enrichSessionNavRows,
  filterSessionNavRows,
  filterSessionViewRows,
  resolveActiveNavRowId,
  resolveContextHeaderSession,
  resolveRegistryAgentBadge,
  resolveSessionNavBadge,
} from '@/lib/session-nav';
import type { AgentSessionSummary } from '@/types';
import { AGENT_REGISTRY } from '@/lib/agents/registry';

describe('session-nav', () => {
  // ❌ Former: the rows also listed job_search (disabled, "clinicInline"), cv_builder and
  // mock_interview. ✅ KAZI-1564: the registry lists only the English tutor.
  it('builds clinic row first, then the English tutor only', () => {
    const rows = buildSessionNavRows('en', 'Clinic');
    expect(rows[0]?.id).toBe('clinic');
    expect(rows[0]?.href).toBe('/en/chat');
    expect(rows.slice(1).map((r) => r.agentId)).toEqual(['english_tutor']);
    for (const retired of ['job_search', 'cv_builder', 'mock_interview', 'career_sprint']) {
      expect(rows.some((r) => r.agentId === retired)).toBe(false);
    }
  });

  it('resolves active row from pathname', () => {
    expect(resolveActiveNavRowId('/en/chat')).toBe('clinic');
    expect(resolveActiveNavRowId('/en/spaces/sp_abc')).toBe('sp_abc');
    // ❌ Former: `/en/cv` and `/en/interview` lit the cv_builder and mock_interview rows.
    // ✅ KAZI-1564: those pages are gone (the middleware sends them to Exam).
    expect(resolveActiveNavRowId('/en/cv')).toBe('clinic');
    expect(resolveActiveNavRowId('/en/interview')).toBe('clinic');
    // ❌ Former: `/zh/english` lit the english_tutor row. ✅ KAZI-1171: that page is gone (the
    // URL redirects to Studio); the English tutor lives in an English Space, lit as a Space row.
    expect(resolveActiveNavRowId('/zh/english')).toBe('clinic');
  });

  it('maps session status to panel badges', () => {
    expect(resolveSessionNavBadge(null)?.kind).toBe('notStarted');
    expect(
      resolveSessionNavBadge({
        session_id: 's1',
        agent_id: 'english_tutor',
        status: 'active',
        title: 'English',
      })?.kind
    ).toBe('inProgress');
    expect(
      resolveSessionNavBadge({
        session_id: 's2',
        agent_id: 'english_tutor',
        status: 'exited',
        title: 'English',
      })?.kind
    ).toBe('resumable');
    expect(
      resolveSessionNavBadge({
        session_id: 's4',
        agent_id: 'english_tutor',
        status: 'archived',
        title: 'English',
      })?.kind
    ).toBe('archived');
    expect(
      resolveSessionNavBadge({
        session_id: 's3',
        agent_id: 'english_tutor',
        status: 'active',
        title: 'English',
        pipeline_state: 'collecting',
      })
    ).toEqual({ kind: 'pipeline', detail: 'collecting' });
  });

  it('enriches registry rows with current session badges', () => {
    const rows = buildSessionNavRows('en', 'Clinic');
    const sessions = new Map<string, AgentSessionSummary>([
      [
        'english_tutor',
        {
          session_id: 'sess_et',
          agent_id: 'english_tutor',
          status: 'active',
          title: 'IELTS speaking',
          pipeline_state: 'collecting',
        },
      ],
    ]);

    const enriched = enrichSessionNavRows(rows, sessions);
    const etRow = enriched.find((row) => row.agentId === 'english_tutor');
    expect(etRow?.badge).toBe('pipeline');
    expect(etRow?.badgeDetail).toBe('collecting');

    expect(enrichSessionNavRows(rows, new Map()).find((row) => row.agentId === 'english_tutor')?.badge).toBe(
      'notStarted'
    );
  });

  it('resolveRegistryAgentBadge maps static and session states', () => {
    const et = AGENT_REGISTRY.find((a) => a.agentId === 'english_tutor')!;
    expect(resolveRegistryAgentBadge(et, null)).toBeNull();
    expect(
      resolveRegistryAgentBadge(et, {
        session_id: 's1',
        agent_id: 'english_tutor',
        status: 'active',
        title: 'English',
        pipeline_state: 'collecting',
      })?.kind
    ).toBe('pipeline');
  });

  it('resolveContextHeaderSession returns null for non-hub paths', () => {
    const sessions = new Map<string, AgentSessionSummary>([
      ['cv_builder', { session_id: 's1', agent_id: 'cv_builder', status: 'active', title: 'CV' }],
    ]);
    expect(resolveContextHeaderSession('/en/chat', new Map())).toBeNull();
    // ❌ Former: `/en/cv` was the CV builder's hub path. ✅ KAZI-1564: no page, no header session.
    expect(resolveContextHeaderSession('/en/jobs', sessions)).toBeNull();
    expect(resolveContextHeaderSession('/en/cv', sessions)).toBeNull();
    expect(resolveContextHeaderSession('/en/interview', sessions)).toBeNull();
  });

  it('builds session view rows with clinic first and sorted agent sessions', () => {
    const sessions = new Map<string, AgentSessionSummary>([
      [
        'english_tutor',
        {
          session_id: 'sess_et',
          agent_id: 'english_tutor',
          status: 'active',
          title: 'IELTS speaking',
          updated_at: '2026-07-12T10:00:00Z',
        },
      ],
      // A retired agent's session (KAZI-1564): it has no page, so it is not a row.
      [
        'mock_interview',
        {
          session_id: 'sess_mi',
          agent_id: 'mock_interview',
          status: 'active',
          title: 'PM interview',
          updated_at: '2026-07-13T10:00:00Z',
        },
      ],
    ]);

    const rows = buildSessionViewRows('en', 'Clinic', sessions);
    expect(rows[0]?.kind).toBe('clinic');
    expect(rows.slice(1).map((r) => r.agentId)).toEqual(['english_tutor']);
    expect(rows[1]?.sessionTitle).toBe('IELTS speaking');
  });

  it('filters agent and session rows by list query', () => {
    const rows = buildSessionNavRows('en', 'Clinic');
    const sessions = new Map<string, AgentSessionSummary>([
      [
        'english_tutor',
        {
          session_id: 'sess_et',
          agent_id: 'english_tutor',
          status: 'active',
          title: 'IELTS speaking',
        },
      ],
    ]);
    const enriched = enrichSessionNavRows(rows, sessions);
    expect(filterSessionNavRows(enriched, 'speaking').some((r) => r.agentId === 'english_tutor')).toBe(
      true
    );
    expect(filterSessionNavRows(enriched, 'zzz')).toHaveLength(0);

    const sessionRows = buildSessionViewRows('en', 'Clinic', sessions);
    expect(filterSessionViewRows(sessionRows, 'clinic')).toHaveLength(1);
    expect(filterSessionViewRows(sessionRows, 'speaking')[0]?.agentId).toBe('english_tutor');
  });
});

describe('activeConversationRowId (KAZI-1537)', () => {
  it('no row is current off Exam: Scenes, Radio, Messages, Me', async () => {
    const { activeConversationRowId } = await import('@/lib/session-nav');
    for (const p of ['/zh/scenes', '/zh/scenes/card/coffee', '/zh/scenes/play', '/zh/radio', '/zh/messages', '/zh/mine']) {
      expect(activeConversationRowId(p, 'zh')).toBeNull();
    }
  });
  it('on Exam it is the row resolveActiveNavRowId gives', async () => {
    const { activeConversationRowId, resolveActiveNavRowId } = await import('@/lib/session-nav');
    for (const p of ['/zh', '/zh/clinic']) {
      expect(activeConversationRowId(p, 'zh')).toBe(resolveActiveNavRowId(p));
    }
  });
});
