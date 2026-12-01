/**
 * @vitest-environment jsdom
 *
 * Studio (KAZI-1171, Owen 2026-10-26; kazispace-ui D20).
 *
 * ❌ Former (D21): one list per kind, a kind with no items left out, an empty Studio
 * pointing back to Chat, and job listings not in Studio.
 * ✅ KAZI-1171: five sections, always, in this order — 英语护照 · 个人电台 · 个人教室 · 求职历史 ·
 * 个人简历. An empty one says so in its own line; 求职历史 linked job recommendations.
 * ✅ KAZI-1560 (KaziSpace is an English-learning partner): 求职历史 (with its "See recommended jobs"
 * button) and 个人简历 are gone, so the side rail has three sections — 英语护照 · 个人电台 · 个人教室.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceAsset, WorkspaceAssetCategory } from '@/types/workspace-asset';

type Counts = Record<WorkspaceAssetCategory, number>;
const zero: Counts = { resume: 0, english: 0, interview: 0 };

const state = vi.hoisted(() => ({
  ready: true,
  authenticated: true,
  data: {} as Record<string, { items: WorkspaceAsset[]; count: number; history: number }>,
  loading: false,
  start: { guides: [] as { id: string; label: string; text: string }[], isLoading: false, error: false },
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('@/hooks/use-auth-ready', () => ({
  useAuthReady: () => ({ ready: state.ready, authenticated: state.authenticated }),
}));
const api = vi.hoisted(() => ({
  archive: vi.fn(async () => ({ success: true, data: { id: 'ca', status: 'archived' } })),
  restore: vi.fn(async () => ({ success: true, data: { id: 'ca', status: 'active' } })),
  views: vi.fn(async () => ({ success: true, data: { view_count: 1 } })),
  toast: vi.fn(),
  insert: vi.fn(),
  deactivate: vi.fn(async () => undefined),
}));
vi.mock('@/lib/leave-to-main-chat', () => ({ leaveToMainChat: api.deactivate }));
vi.mock('@/lib/asset-objects-api', () => ({
  archiveAssetObject: api.archive,
  restoreAssetObject: api.restore,
  recordAssetObjectView: api.views,
}));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof api.toast; requestComposerInsert: typeof api.insert }) => unknown) =>
    select({ showToast: api.toast, requestComposerInsert: api.insert }),
}));
// The passport section is loaded with next/dynamic (its own chunk); here it renders at once.
vi.mock('next/dynamic', () => ({
  default: () =>
    function StudioPassportStub({ authenticated }: { authenticated: boolean }) {
      return <div data-testid="studio-passport">{authenticated ? 'passport:in' : 'passport:out'}</div>;
    },
}));
vi.mock('@/hooks/use-studio-get-started', () => ({
  useStudioGetStarted: () => state.start,
}));
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssets: ({
    category,
    includeArchived,
  }: {
    category: WorkspaceAssetCategory;
    includeArchived?: boolean;
  }) => {
    const key = includeArchived ? `${category}:withArchived` : category;
    const d = state.data[key] ?? { items: [], count: 0, history: 0 };
    return {
      items: d.items,
      categories: { ...zero, [category]: d.count },
      historyCounts: { ...zero, [category]: d.history },
      isLoading: state.loading,
      error: null,
      refresh: () => {},
    };
  },
  useWorkspaceAssetCategoryHistory: () => ({ items: [], isLoading: false }),
  retryWorkspaceAssetIndexing: async () => {},
}));

import { WorkspaceAssetRailHub } from '@/components/workspace/workspace-asset-rail-hub';

function asset(
  category: WorkspaceAssetCategory,
  name: string,
  extra: Partial<WorkspaceAsset> = {}
): WorkspaceAsset {
  return {
    asset_id: `${category}-${name}`,
    category,
    display_name: name,
    is_current: true,
    indexing_status: 'ready',
    mime_type: 'text/markdown',
    ...extra,
  } as WorkspaceAsset;
}

let container: HTMLDivElement;
let root: Root;
const onNavigate = vi.fn();

function render(sections?: 'studio' | 'all') {
  // The app renders Studio inside QueryClientProvider (components/providers.tsx); the radio section
  // (KAZI-1209) reads its status through react-query.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <WorkspaceAssetRailHub locale="en" showCloseButton={false} onNavigate={onNavigate} sections={sections} />
      </QueryClientProvider>
    );
  });
}
const headings = () =>
  Array.from(container.querySelectorAll('section > h2')).map((h) => h.textContent);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  state.ready = true;
  state.authenticated = true;
  state.loading = false;
  state.data = {};
  state.start = { guides: [], isLoading: false, error: false };
  onNavigate.mockReset();
  api.insert.mockClear();
  api.deactivate.mockClear();
  api.archive.mockClear();
  api.restore.mockClear();
  api.views.mockClear();
  api.toast.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const SECTIONS = [
  'studio.sections.passport',
  'studio.sections.radio',
  'studio.sections.classroom',
];
const section = (key: string) =>
  Array.from(container.querySelectorAll('section')).find(
    (el) => el.querySelector(':scope > h2')?.textContent === key
  );

describe('Studio', () => {
  it('shows the three sections in order; resumes and interview results are not shown (KAZI-1560)', () => {
    state.data = {
      resume: { items: [asset('resume', 'Data analyst — English')], count: 1, history: 0 },
      english: { items: [asset('english', 'English report')], count: 1, history: 0 },
      interview: { items: [asset('interview', 'Mock interview')], count: 1, history: 0 },
    };
    render();
    expect(headings()).toEqual(SECTIONS);
    expect(section('studio.sections.passport')?.textContent).toContain('passport:in');
    expect(section('studio.sections.passport')?.textContent).toContain('English report');
    expect(container.textContent).not.toContain('Mock interview');
    expect(container.textContent).not.toContain('Data analyst — English');
  });

  it('keeps every section when the user has nothing, each saying so', () => {
    render();
    expect(headings()).toEqual(SECTIONS);
    expect(container.querySelector('[data-testid="studio-empty"]')).toBeNull();
    // An English interface is offered the radio (KAZI-1442): its section asks the server instead of
    // saying Coming soon. What the radio section then shows is covered in kazi-1209-studio-radio.test.tsx.
    expect(section('studio.sections.radio')?.querySelector('[data-testid^="studio-radio"]')).not.toBeNull();
    expect(section('studio.sections.radio')?.textContent).not.toContain('studio.comingSoon');
    expect(container.querySelector('[data-testid="studio-classroom"]')?.textContent).toBe('studio.comingSoon');
    expect(container.textContent).not.toContain('studio.jobHistoryEmpty');
    expect(container.textContent).not.toContain('studio.resumesEmpty');
  });

  it('keeps a kind that only has older versions', () => {
    state.data = { english: { items: [], count: 0, history: 2 } };
    render();
    expect(section('studio.sections.passport')?.textContent).toContain('cv.railHub.tileEnglish');
  });

  it('keeps the lists while loading or signed out, so their own state shows', () => {
    state.loading = true;
    render();
    expect(section('studio.sections.passport')?.textContent).toContain('cv.railHub.tileEnglish');

    state.loading = false;
    state.authenticated = false;
    render();
    expect(container.textContent).toContain('cv.railHub.assetV2.loginRequired');
    expect(section('studio.sections.passport')?.textContent).toContain('passport:out');
  });

  // ❌ Former (KAZI-1171): Job history linked the job recommendations. ✅ KAZI-1560: no job search.
  it('has no Job history, no "See recommended jobs" button and no Resumes', () => {
    render();
    expect(container.querySelector('[data-testid="studio-job-recommendations"]')).toBeNull();
    expect(container.textContent).not.toContain('studio.viewJobs');
    expect(headings()).not.toContain('studio.sections.jobHistory');
    expect(headings()).not.toContain('studio.sections.resumes');
  });

  describe('Get started (D25)', () => {
    const guides = [
      { id: 'cet4', label: '练习四级英语', text: '我想练习四级英语考试' },
      { id: 'search', label: '快速搜索', text: '帮我快速搜索：今年哪些技术岗位需求最大' },
    ];
    const row = () => container.querySelector('[data-testid="studio-get-started"]');

    it('shows the server\'s buttons, in order, above the lists', () => {
      state.start = { guides, isLoading: false, error: false };
      render();
      expect(headings()).toEqual(['studio.start.title', ...SECTIONS]);
      expect(Array.from(row()!.querySelectorAll('button')).map((b) => b.firstChild?.textContent)).toEqual([
        '练习四级英语',
        '快速搜索',
      ]);
      // The text a tap puts in the composer is there for screen readers too.
      expect(row()!.querySelector('button .sr-only')?.textContent).toBe(': 我想练习四级英语考试');
    });

    // KAZI-1485 (Studio 0.5.1, D25 narrowed by D36): a tap opens Exam in Chat mode, the English
    // Space, and its text goes to the `exam` target, which only that Space's composer takes.
    // ❌ Former: it left a current specialist and filled the main chat (`clinic`, `/en/chat`).
    it('a tap fills Exam\'s composer and opens Exam; nothing is sent', async () => {
      vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true');
      state.start = { guides, isLoading: false, error: false };
      render();
      const button = row()!.querySelectorAll('button')[1] as HTMLButtonElement;
      await act(async () => {
        button.click();
      });
      expect(api.deactivate).not.toHaveBeenCalled();
      expect(api.insert).toHaveBeenCalledWith(
        '帮我快速搜索：今年哪些技术岗位需求最大',
        'exam',
        'replace',
        'studio.start.draftReplaced'
      );
      expect(onNavigate).toHaveBeenCalledWith('/en/spaces?template=ielts_prep');
      // A second tap does nothing more.
      await act(async () => {
        button.click();
      });
      expect(api.insert).toHaveBeenCalledTimes(1);
      vi.unstubAllEnvs();
    });

    // #313 review: with Spaces off, a current specialist is left first, as before D36, so the
    // text lands in the main chat and not in the specialist's composer.
    it('with Spaces off, Exam is the main chat: a current specialist is left first, then the text goes to its composer', async () => {
      vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'false');
      state.start = { guides, isLoading: false, error: false };
      render();
      await act(async () => {
        (row()!.querySelectorAll('button')[1] as HTMLButtonElement).click();
      });
      expect(api.deactivate).toHaveBeenCalledWith('en');
      expect(api.deactivate.mock.invocationCallOrder[0]).toBeLessThan(api.insert.mock.invocationCallOrder[0]);
      expect(api.insert).toHaveBeenCalledWith(
        '帮我快速搜索：今年哪些技术岗位需求最大',
        'clinic',
        'replace',
        'studio.start.draftReplaced'
      );
      expect(onNavigate).toHaveBeenCalledWith('/en/chat');
      vi.unstubAllEnvs();
    });

    it('is hidden when it fails or is empty; the sections stay', () => {
      for (const start of [
        { guides, isLoading: false, error: true },
        { guides: [], isLoading: false, error: false },
      ]) {
        state.start = start;
        render();
        expect(row()).toBeNull();
        expect(headings()).toEqual(SECTIONS);
      }
    });

    it('shows a skeleton while loading', () => {
      state.start = { guides: [], isLoading: true, error: false };
      render();
      expect(container.querySelector('[data-testid="studio-get-started-loading"]')).not.toBeNull();
    });

    it('is not shown signed out', () => {
      state.start = { guides, isLoading: false, error: false };
      state.authenticated = false;
      render();
      expect(row()).toBeNull();
    });
  });

  it('has no spaces tile and no jobs tile (❌ D21 → ✅ KAZI-1171; KAZI-1560: no jobs at all)', () => {
    render();
    expect(container.textContent).not.toContain('tileSpaces');
    expect(container.textContent).not.toContain('tileJobs');
  });

  // ❌ Former (Core Assets §6.4): resumes showed view counts, could be archived and restored, and
  // opening one recorded a view. ✅ KAZI-1560: resumes are no longer shown, so neither is any of that.
  describe('view counts, and no resume archive (KAZI-1560)', () => {
    const report = asset('english', 'English report', { view_count: 14 });
    const resume = asset('resume', 'Data analyst', {
      view_count: 14,
      object_status: 'active',
      provenance: { core_asset_id: 'ca_1' },
    });

    it('shows an English asset\'s view count', () => {
      state.data = { english: { items: [report], count: 1, history: 0 } };
      render();
      expect(container.querySelector('[data-testid="studio-view-count"]')?.textContent).toBe('studio.views');
    });

    it('opens an English asset without recording a resume view', async () => {
      const onOpenAsset = vi.fn();
      state.data = { english: { items: [report], count: 1, history: 0 } };
      act(() => {
        root.render(
          <QueryClientProvider client={new QueryClient()}>
            <WorkspaceAssetRailHub locale="en" showCloseButton={false} onOpenAsset={onOpenAsset} />
          </QueryClientProvider>
        );
      });
      const open = container.querySelector('button[title="English report"]') as HTMLButtonElement;
      await act(async () => {
        open.click();
      });
      expect(onOpenAsset).toHaveBeenCalledWith(report);
      expect(api.views).not.toHaveBeenCalled();
    });

    it('shows no resume, no archive button and no Archived list, even when the server has them', () => {
      const old = asset('resume', 'First draft', {
        object_status: 'archived',
        provenance: { core_asset_id: 'ca_0' },
      });
      state.data = {
        resume: { items: [resume], count: 1, history: 0 },
        'resume:withArchived': { items: [resume, old], count: 2, history: 0 },
      };
      render();
      expect(headings()).toEqual(SECTIONS);
      expect(container.querySelector('[data-testid="studio-archive"]')).toBeNull();
      expect(container.querySelector('[data-testid="studio-archived-object"]')).toBeNull();
      expect(container.textContent).not.toContain('Data analyst');
      expect(container.textContent).not.toContain('First draft');
    });
  });
});

// KAZI-1485 (Owen 2026-11-26, kazispace-ui D36, Studio 0.5): the Studio page has two sections,
// English passport and My classroom. The side rail (the default) adds the radio; KAZI-1560 took
// out its Job history and Resumes.
describe('the Studio page (D36)', () => {
  it('shows only English passport and My classroom, in that order', () => {
    state.data = {
      resume: { items: [asset('resume', 'Data analyst — English')], count: 1, history: 0 },
      english: { items: [asset('english', 'English report')], count: 1, history: 0 },
      interview: { items: [asset('interview', 'Mock interview')], count: 1, history: 0 },
    };
    render('studio');
    expect(headings()).toEqual(['studio.sections.passport', 'studio.sections.classroom']);
    expect(section('studio.sections.passport')?.textContent).toContain('English report');
    expect(container.textContent).not.toContain('Data analyst — English');
    expect(container.textContent).not.toContain('Mock interview');
    expect(container.querySelector('[data-testid="studio-classroom"]')?.textContent).toBe('studio.comingSoon');
  });

  it('the side rail keeps passport, radio and classroom (KAZI-1560)', () => {
    render();
    expect(headings()).toEqual(SECTIONS);
  });
});
