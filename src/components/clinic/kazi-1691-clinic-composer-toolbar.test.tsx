/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock('@/components/clinic/clinic-starter', () => ({
  ClinicStarterCapabilityToolbar: () => <div data-testid="starter-chips" />,
}));
vi.mock('@/lib/api-client', () => ({ patchMe: vi.fn(), getMe: vi.fn() }));

import { ClinicComposerToolbar } from '@/components/clinic/clinic-composer-toolbar';
import { useAuthStore } from '@/lib/store';
import type { SpaceStarterConfig } from '@/lib/spaces/starter-prompts/types';
import type { User } from '@/types';

const USER: User = { id: '7', displayName: 'U', createdAt: '', updatedAt: '', preferencesUpdatedAt: 'T1' };
const CFG = {} as SpaceStarterConfig;

/**
 * KAZI-1691 (kazispace-ai #379 review): the Clinic composer toolbar shows the search controls for a logged-in
 * user and not for a logged-out one, and the starter's capability chips come first on the narrow row.
 */
describe('ClinicComposerToolbar', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const render = (isLoggedIn: boolean, starterCfg: SpaceStarterConfig | null) => {
    useAuthStore.setState({ isLoggedIn, user: isLoggedIn ? { ...USER } : null });
    act(() => root.render(<ClinicComposerToolbar isLoggedIn={isLoggedIn} starterCfg={starterCfg} />));
  };
  const q = (id: string) => host.querySelector(`[data-testid="${id}"]`);

  it('logged out, no starter: nothing', () => {
    render(false, null);
    expect(q('clinic-composer-toolbar')).toBeNull();
  });

  it('logged out with a starter: chips only, no search controls', () => {
    render(false, CFG);
    expect(q('starter-chips')).not.toBeNull();
    expect(q('search-prefs-toggles')).toBeNull();
  });

  it('logged in, no starter: the search controls', () => {
    render(true, null);
    expect(q('search-prefs-toggles')).not.toBeNull();
    expect(q('starter-chips')).toBeNull();
  });

  it('logged in with a starter: chips first, then the search controls', () => {
    render(true, CFG);
    const row = q('clinic-composer-toolbar')!;
    const ids = Array.from(row.children).map((el) => el.getAttribute('data-testid'));
    expect(ids).toEqual(['starter-chips', 'search-prefs-toggles']);
  });
});
