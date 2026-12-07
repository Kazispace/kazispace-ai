/**
 * @vitest-environment jsdom
 *
 * KAZI-1577 — the read-only preview's copy comes from kazispace-ui (Studio 0.6.2):
 * `studio.preview.{loading,unavailable,openFailed,close}` plus `nav.backTo`.
 *
 * | describe | guards | what breaks without it |
 * | --- | --- | --- |
 * | the locale files | the four keys exist in all five locales; the old `cv.*` copies are gone | a locale shows a raw key, or two copies drift |
 * | the preview panel | its loading and unavailable states read `studio.preview.*` | the preview falls back to the CV namespace |
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));

const LOCALES = { en, ru, kk, uz, zh } as Record<string, Record<string, unknown>>;
const KEYS = ['loading', 'unavailable', 'openFailed', 'close'];
const RETIRED = [
  ['cv', 'railHub', 'backToHub'],
  ['cv', 'railHub', 'assetV2', 'previewLoading'],
  ['cv', 'railHub', 'assetV2', 'previewUnavailable'],
  ['cv', 'railHub', 'assetV2', 'deepLinkFailed'],
];

function at(obj: unknown, path: string[]): unknown {
  return path.reduce<unknown>(
    (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
    obj
  );
}

describe('the locale files', () => {
  it.each(Object.keys(LOCALES))('%s has every studio.preview key, non-empty', (loc) => {
    for (const k of KEYS) {
      const v = at(LOCALES[loc], ['studio', 'preview', k]);
      expect(typeof v === 'string' && v.length > 0, `${loc}: studio.preview.${k}`).toBe(true);
    }
  });

  it.each(Object.keys(LOCALES))('%s no longer carries the old cv.* copies', (loc) => {
    for (const path of RETIRED) {
      expect(at(LOCALES[loc], path), `${loc}: ${path.join('.')}`).toBeUndefined();
    }
  });

  // KAZI-1584 C: copy names no kind of thing, and points to Studio. ❌ Former (Studio 0.6.2):
  // "Preview is not available for this file." / "Could not open this file. Try again from the asset list."
  it('English matches kazispace-ui Studio 0.7.1', () => {
    expect(at(en, ['studio', 'preview'])).toEqual({
      loading: 'Loading preview…',
      unavailable: "There's no preview for this.",
      openFailed: "Couldn't open this. Try again from Studio.",
      close: 'Close panel',
    });
  });
});

describe('the preview panel', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const asset = {
    asset_id: 'wa_1',
    display_name: 'Notes.md',
    mime_type: 'text/markdown',
  } as never;

  it('reads studio.preview.* while loading and when there is nothing to show', async () => {
    const { WorkspaceAssetPreviewPanel } = await import('./workspace-asset-preview-panel');
    await act(async () => {
      root.render(<WorkspaceAssetPreviewPanel asset={asset} isLoading />);
    });
    expect(container.textContent).toContain('studio.preview.loading');

    await act(async () => {
      root.render(<WorkspaceAssetPreviewPanel asset={asset} />);
    });
    expect(container.textContent).toContain('studio.preview.unavailable');
    expect(container.textContent).not.toMatch(/\bcv\./);
  });
});
