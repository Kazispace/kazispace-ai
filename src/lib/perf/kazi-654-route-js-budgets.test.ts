import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

import routeJsBudgets from '@/lib/perf/route-js-budgets.json';

describe('KAZI-654 per-route JS budget gate', () => {
  // ❌ Former: four routes (cv, english, interview, space). ✅ KAZI-1171: `/english` is gone,
  // so its budget went with it. ✅ KAZI-1564: `/interview` is gone too, and the CV builder's
  // rail chunk is now the Studio assets rail only (`workspace_rail`) — two remain. ✅ KAZI-1584 (D64): that panel
  // beside the chat is gone, so `workspace_rail` went with it — one remains.
  it('defines a budget for each target route', () => {
    expect(Object.keys(routeJsBudgets.routes).sort()).toEqual(['space']);
    for (const [name, budget] of Object.entries(routeJsBudgets.routes) as [
      string,
      { page_key?: string; loadable_key?: string; first_js_decoded_bytes: number; measured_decoded_bytes: number }
    ][]) {
      // Each route measures either a page's first-load JS (page_key) or a
      // specific next/dynamic() chunk's own files (loadable_key) — never
      // both, and never neither (KAZI-654 PR #209 review: a redirect-only
      // page's page_key silently re-measures a shared layout import instead
      // of the route's real content, so the rail uses loadable_key).
      const key = 'page_key' in budget ? budget.page_key : budget.loadable_key;
      expect(key, name).toBeTruthy();
      if ('page_key' in budget) {
        expect(budget.page_key, name).toMatch(/^\/\[locale\]\/\(workspace\)\//);
      } else {
        expect(budget.loadable_key, name).toContain(' -> ');
      }
      expect(budget.first_js_decoded_bytes, name).toBeGreaterThan(0);
      // Budgets must be traceable to a real measured build, not guessed.
      expect(budget.measured_decoded_bytes, name).toBeGreaterThan(0);
      expect(budget.first_js_decoded_bytes, name).toBeGreaterThan(
        budget.measured_decoded_bytes
      );
    }
    expect(routeJsBudgets.unit).toBe('decoded_bytes');
  });

  it('is wired into the hard build gate and the optional test/CI gate', () => {
    const pkg = JSON.parse(
      readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf8')
    );
    expect(pkg.scripts.build).toMatch(/check-route-js-budgets\.mjs/);
    expect(pkg.scripts.build).not.toMatch(/check-route-js-budgets\.mjs --optional/);
    expect(pkg.scripts.test).toMatch(/check-route-js-budgets\.mjs --optional/);
  });

  it('scopes each route to its own app-build-manifest page key or loadable chunk', () => {
    const src = readFileSync(
      path.resolve(__dirname, '../../../scripts/check-route-js-budgets.mjs'),
      'utf8'
    );
    expect(src).toMatch(/route-js-budgets\.json/);
    // KAZI-665: the app-build-manifest.pages iteration itself moved into the
    // shared scripts/lib/js-budget-measure.mjs (collectManifestFiles), reused
    // by check-clinic-js-budget.mjs too — assert the route script still does
    // an *exact* single-key match via its predicate, not a broad scan.
    expect(src).toMatch(/pageKey\s*===\s*budget\.page_key/);
    // KAZI-654 PR #209 review: "cv" is a redirect-only page, so it must be
    // measured via its actual next/dynamic() chunk (react-loadable-manifest),
    // not the app-build-manifest page key — assert the script still branches
    // on this rather than silently falling back to page_key for everything.
    expect(src).toMatch(/react-loadable-manifest\.json/);
    expect(src).toMatch(/collectLoadableFiles/);

    const sharedLibSrc = readFileSync(
      path.resolve(__dirname, '../../../scripts/lib/js-budget-measure.mjs'),
      'utf8'
    );
    expect(sharedLibSrc).toMatch(/manifest\.pages\s*\?\?\s*\{\}/);
    // Review on PR #219: matching the iteration alone doesn't prove the
    // predicate is actually applied as a filter -- someone could drop
    // `matchPageKey(pageKey)` entirely (collecting every page's files) and
    // the assertion above would still pass. Pin the actual filter call.
    expect(sharedLibSrc).toMatch(/matchPageKey\(pageKey\)/);
  });

  // ❌ Former: two cases on the workspace rail's next/dynamic() chunk (its loadable key, and its size against the
  // shared space graph when a build exists). ✅ KAZI-1584 (D64): the rail is gone; the script keeps its loadable-chunk
  // branch (checked above) for a future chunk budget.
});
