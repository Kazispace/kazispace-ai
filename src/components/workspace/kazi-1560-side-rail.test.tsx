/**
 * @vitest-environment jsdom
 *
 * KAZI-1560: the workspace side rail no longer shows job search, resumes or interviews.
 * ❌ Former: the asset rail (NEXT_PUBLIC_WORKSPACE_ASSET_RAIL_V2) had Job history (mock interview
 * results plus "See recommended jobs") and Resumes; its fallback had a Career zone (new resume,
 * readiness, interview, CV and interview sessions) and a Work zone (jobs).
 * ✅ Now: English passport, radio and classroom on the asset rail; English sessions and Spaces on
 * the fallback.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentSessionSummary } from '@/types';
import type { WorkspaceAsset, WorkspaceAssetCategory } from '@/types/workspace-asset';

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('@/hooks/use-auth-ready', () => ({
  useAuthReady: () => ({ ready: true, authenticated: true }),
}));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('@/hooks/use-studio-get-started', () => ({
  useStudioGetStarted: () => ({ guides: [], isLoading: false, error: false }),
}));
vi.mock('@/components/workspace/studio-radio', () => ({ StudioRadio: () => null }));

// Every category has one current item, so a section that still rendered it would show it.
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssets: ({ category }: { category: WorkspaceAssetCategory }) => ({
    items: [
      {
        asset_id: `${category}-1`,
        category,
        display_name: `${category} item`,
        is_current: true,
        indexing_status: 'ready',
        mime_type: 'text/markdown',
      } as WorkspaceAsset,
    ],
    categories: { resume: 1, english: 1, interview: 1 },
    historyCounts: { resume: 0, english: 0, interview: 0 },
    isLoading: false,
    error: null,
    refresh: () => {},
  }),
  useWorkspaceAssetCategoryHistory: () => ({ items: [], isLoading: false }),
  retryWorkspaceAssetIndexing: async () => {},
}));

const sessionsByAgent = vi.hoisted(() => ({ value: {} as Record<string, AgentSessionSummary[]> }));
vi.mock('@/hooks/use-agent-session-list', () => ({
  useAgentSessionList: (agentId: string) => ({
    sessions: sessionsByAgent.value[agentId] ?? [],
    isLoading: false,
    refresh: () => {},
  }),
}));
vi.mock('@/lib/store', () => ({
  useAuthStore: (select: (s: { isLoggedIn: boolean }) => unknown) => select({ isLoggedIn: true }),
  useUIStore: (select: (s: Record<string, unknown>) => unknown) =>
    select({ showToast: () => {}, requestComposerInsert: () => {} }),
}));

import { WorkspaceAssetRailHub } from '@/components/workspace/workspace-asset-rail-hub';
import { WorkspaceSideRailHub } from '@/components/workspace/workspace-side-rail-hub';

let root: Root;
let host: HTMLDivElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  sessionsByAgent.value = {};
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const headings = () => Array.from(host.querySelectorAll('section > h2')).map((h) => h.textContent);

describe('asset rail (RAIL_V2 on)', () => {
  it('has no Job history, no "See recommended jobs" and no Resumes', () => {
    const onNavigate = vi.fn();
    act(() => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <WorkspaceAssetRailHub locale="en" showCloseButton={false} onNavigate={onNavigate} />
        </QueryClientProvider>
      );
    });
    expect(headings()).toEqual([
      'studio.sections.passport',
      'studio.sections.radio',
      'studio.sections.classroom',
    ]);
    const text = host.textContent ?? '';
    expect(text).not.toContain('studio.sections.jobHistory');
    expect(text).not.toContain('studio.viewJobs');
    expect(text).not.toContain('studio.sections.resumes');
    expect(host.querySelector('[data-testid="studio-job-recommendations"]')).toBeNull();
    // The interview / resume asset categories are not shown; English is.
    expect(text).not.toContain('resume item');
    expect(text).not.toContain('interview item');
    expect(text).not.toContain('cv.railHub.assetV2.categoryInterview');
    expect(text).not.toContain('cv.railHub.assetV2.categoryResume');
    expect(text).toContain('english item');
  });
});

describe('fallback rail (RAIL_V2 off)', () => {
  it('has no resume, readiness, interview or jobs entries', () => {
    const session = (agent_id: string, title: string): AgentSessionSummary => ({
      session_id: `${agent_id}-1`,
      agent_id,
      status: 'active',
      title,
    });
    sessionsByAgent.value = {
      cv_builder: [session('cv_builder', 'My CV')],
      mock_interview: [session('mock_interview', 'Mock round')],
      english_tutor: [session('english_tutor', 'IELTS prep')],
    };
    act(() => {
      root.render(<WorkspaceSideRailHub locale="en" showCloseButton={false} onNavigate={() => {}} />);
    });
    const text = host.textContent ?? '';
    for (const key of [
      'cv.railHub.zoneCareer',
      'cv.railHub.zoneWork',
      'cv.railHub.assetNewResume',
      'cv.railHub.assetReadiness',
      'cv.railHub.tileInterview',
      'cv.railHub.tileJobs',
      'My CV',
      'Mock round',
    ]) {
      expect(text).not.toContain(key);
    }
    expect(text).toContain('IELTS prep');
    expect(text).toContain('cv.railHub.tileSpaces');
  });
});
