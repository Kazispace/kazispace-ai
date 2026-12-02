/**
 * @vitest-environment jsdom
 *
 * KAZI-1564 (Owen: "简历保留只读、其余去考试"): job search, CVs and mock interviews are deleted.
 *
 * - `/cv`, `/jobs`, `/interview` and everything under them open Exam (`topLevelHref(locale, 'exam')`),
 *   from the middleware, signed out too.
 * - The one résumé link an old chat reply can carry, the server's `hub_preview_path`
 *   (`/{locale}/workspace?asset={id}`), still opens the user's own résumé in Studio
 *   (`/{locale}/clinic/hub?asset={id}`), read-only: no edit, export, template or upload controls.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextRequest } from 'next/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceAssetDetail } from '@/types/workspace-asset';

const nav = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => '/en/clinic/hub',
  redirect: nav.redirect,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));

const RESUME: WorkspaceAssetDetail = {
  asset_id: 'wa_av_3_source_md',
  category: 'resume',
  display_name: 'Trade manager.md',
  subtitle: 'Updated 2026-07-30',
  mime_type: 'text/markdown',
  content: '# Jane Doe\n\n## Experience\n- Trade manager, Acme (2020–2026)',
} as unknown as WorkspaceAssetDetail;

const api = vi.hoisted(() => ({ detail: vi.fn() }));
vi.mock('@/lib/workspace-assets-api', () => ({
  fetchWorkspaceAssetDetail: api.detail,
}));
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssetPreview: (asset: { asset_id: string } | null, enabled: boolean) => ({
    data: asset && enabled ? '# Jane Doe\n\n## Experience\n- Trade manager, Acme (2020–2026)' : undefined,
    isLoading: false,
    error: null,
  }),
}));
// The Studio grid is not under test here (its own tests: studio-hub.test.tsx).
vi.mock('@/components/workspace/workspace-asset-rail-hub', () => ({
  WorkspaceAssetRailHub: () => <div data-testid="studio-grid" />,
}));

const SRC = __dirname;
const ROOT = path.resolve(SRC, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(tsx?|json)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

async function middlewareRedirect(url: string): Promise<{ status: number; location: string | null }> {
  const { default: middleware } = await import('@/middleware');
  const res = middleware(new NextRequest(url));
  const location = res.headers.get('location');
  return { status: res.status, location: location ? new URL(location).pathname : null };
}

describe('KAZI-1564 — retired job / CV / interview URLs open Exam', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('their route folders are gone', () => {
    for (const segment of ['jobs', 'interview', 'cv']) {
      expect(existsSync(path.join(SRC, `app/[locale]/(workspace)/${segment}`)), segment).toBe(false);
    }
    expect(existsSync(path.join(SRC, 'app/api/cv'))).toBe(false);
  });

  it('nothing in src links to them', () => {
    const link = /[`'"]\/(?:\$\{[^}]+\}|[a-z]{2})\/(?:cv|jobs|interview)\b/;
    // english-only.ts names such paths in the doc comment of the filter that hides them.
    const hits = files(SRC)
      .filter((f) => !f.endsWith(path.join('lib', 'english-only.ts')))
      .filter((f) => link.test(readFileSync(f, 'utf8')));
    expect(hits.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it.each([
    ['/zh/jobs', '/zh/spaces'],
    ['/en/jobs/1', '/en/spaces'],
    ['/ru/interview', '/ru/spaces'],
    ['/en/interview/readiness', '/en/spaces'],
    ['/zh/cv', '/zh/spaces'],
    ['/en/cv/documents', '/en/spaces'],
    ['/kk/cv/documents/42', '/kk/spaces'],
    ['/uz/job-recommendations', '/uz/spaces'],
  ])('%s → Exam (%s), signed out, before the login gate', async (from, to) => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true');
    const res = await middlewareRedirect(`https://kazispace.ai${from}`);
    expect(res.status).toBe(307);
    expect(res.location).toBe(to);
  });

  it('Exam is the main chat when Spaces are off (the same href as the tab bar)', async () => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'false');
    const { topLevelHref } = await import('@/lib/top-level-nav');
    const res = await middlewareRedirect('https://kazispace.ai/en/jobs/7');
    expect(res.location).toBe(topLevelHref('en', 'exam'));
    expect(res.location).toBe('/en/chat');
  });

  it('leaves look-alike paths and the résumé preview link alone', async () => {
    const { retiredCareerRedirectPath } = await import('@/middleware');
    for (const p of ['/cvx', '/jobsearch', '/interviews', '/workspace', '/clinic/hub', '/spaces/cv', '/chat']) {
      expect(retiredCareerRedirectPath('en', p), p).toBeNull();
    }
    // Signed out, the preview link goes to sign-in (it is the user's own résumé), not to Exam.
    const res = await middlewareRedirect('https://kazispace.ai/en/workspace?asset=wa_1');
    expect(res.location).toBe('/en/login');
  });
});

describe('KAZI-1564 — an old chat reply’s résumé link opens a read-only preview', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    api.detail.mockResolvedValue({ success: true, data: RESUME });
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    nav.search = '';
    vi.clearAllMocks();
  });

  it('the server’s hub_preview_path (/workspace?asset=…) redirects to the Studio preview', async () => {
    const { default: WorkspaceAliasPage } = await import('@/app/[locale]/(workspace)/workspace/page');
    expect(() =>
      WorkspaceAliasPage({ params: { locale: 'en' }, searchParams: { asset: 'wa_av_3_source_md' } })
    ).toThrow('NEXT_REDIRECT /en/clinic/hub?asset=wa_av_3_source_md');
  });

  it('Studio renders the résumé with no edit, export, template or upload controls', async () => {
    nav.search = 'asset=wa_av_3_source_md';
    const { ClinicWorkspaceHubShell } = await import('@/components/workspace/clinic-workspace-hub-shell');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <ClinicWorkspaceHubShell locale="en" />
        </QueryClientProvider>
      );
    });
    // The deep link loads the asset (react-query), then switches to the preview.
    for (let i = 0; i < 20 && !container.textContent?.includes('Jane Doe'); i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }

    expect(api.detail).toHaveBeenCalledWith('wa_av_3_source_md');
    expect(container.querySelector('h1')?.textContent).toBe('Trade manager.md');
    expect(container.textContent).toContain('Jane Doe');
    expect(container.textContent).toContain('Trade manager, Acme');

    // The only control is the header's back button; nothing to type into.
    const buttons = Array.from(container.querySelectorAll('button'));
    // KAZI-1577: back is kazispace-ui `nav.backTo` ("Back to Studio"). ❌ Former: `cv.railHub.backToHub`.
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['nav.backTo']);
    expect(container.querySelectorAll('input, textarea, select, form')).toHaveLength(0);
    const text = `${container.textContent} ${Array.from(container.querySelectorAll('[aria-label]'))
      .map((el) => el.getAttribute('aria-label'))
      .join(' ')}`;
    expect(text).not.toMatch(/edit|export|download|template|upload|regenerate|new ?cv/i);
    // KAZI-1577: the preview reads no `cv.*` key (its copy is kazispace-ui `studio.preview.*` / `nav.*`).
    expect(text).not.toMatch(/\bcv\./);
  });

  it('the preview component has no CV builder controls in its source either', () => {
    for (const rel of [
      'components/workspace/workspace-asset-preview-panel.tsx',
      'components/workspace/clinic-workspace-hub-shell.tsx',
    ]) {
      const src = readFileSync(path.join(SRC, rel), 'utf8');
      expect(src, rel).not.toMatch(/export(Cv|Pdf|Docx)|switchTemplate|onDownload|CvPreviewPane|useCvAgent/);
    }
  });
});
