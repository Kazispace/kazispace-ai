import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

describe('KAZI-573 keep-alive shell contracts', () => {
  it('workspace layout owns SpaceWorkspace keep-alive, spaces page does not remount it', () => {
    const workspace = readFileSync(
      path.resolve(__dirname, '../../app/[locale]/(workspace)/layout.tsx'),
      'utf8'
    );
    const spacesLayout = readFileSync(
      path.resolve(__dirname, '../../app/[locale]/(workspace)/spaces/layout.tsx'),
      'utf8'
    );
    const page = readFileSync(
      path.resolve(
        __dirname,
        '../../app/[locale]/(workspace)/spaces/[spaceId]/page.tsx'
      ),
      'utf8'
    );
    expect(workspace).toMatch(/SpaceWorkspaceKeepAlive/);
    expect(spacesLayout).not.toMatch(/SpaceWorkspaceKeepAlive/);
    expect(page).not.toMatch(/SpaceWorkspace/);
    expect(page).toMatch(/return null/);
  });

  it('keeps cached workspaces mounted when the route is Clinic', () => {
    const host = readFileSync(
      path.resolve(__dirname, './space-workspace-keep-alive.tsx'),
      'utf8'
    );
    expect(host).not.toMatch(/if \(!spaceId\) return children/);
    expect(host).toMatch(/hideRouteChildren/);
    expect(host).toMatch(/clinicCached/);
    expect(host).toMatch(/ClinicShell locale=\{locale\} active=\{isClinic\}/);
  });

  // ❌ Former: also "does not mount panels when inactive" (the job sprint's panel workspace;
  // KAZI-1564 removed it).
  it('hides inactive workspaces', () => {
    const host = readFileSync(
      path.resolve(__dirname, './space-workspace-keep-alive.tsx'),
      'utf8'
    );
    expect(host).toMatch(/active=\{active\}/);
    expect(host).toMatch(/!active && 'hidden'/);
  });

  // ❌ Former: ClinicShell and SpaceChatPane gated the side panel's open / toggle events on `active`, so a cached,
  // hidden workspace did not open its panel. ✅ KAZI-1584 (D64): the panel and its events are gone; what stays is
  // that ClinicShell does not remount-bootstrap and that neither listens on window.
  it('ClinicShell does not remount-bootstrap', () => {
    const shell = readFileSync(
      path.resolve(__dirname, '../clinic/clinic-shell.tsx'),
      'utf8'
    );
    expect(shell).toMatch(/didClinicBootstrapRef/);
    expect(shell).toMatch(/alignToLatest:\s*true/);
    expect(shell).not.toMatch(/WORKSPACE_RAIL/);
  });

  it('SpaceChatPane does not listen on window', () => {
    const pane = readFileSync(
      path.resolve(__dirname, './space-chat-pane.tsx'),
      'utf8'
    );
    expect(pane).not.toMatch(/window\.addEventListener/);
  });
});
