/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { getRememberedPhone, getPendingOtpPhone, setPendingOtpPhone } from '@/lib/auth';
import { BUNDLED_DIRECTORY, setSession } from '@/lib/region';
import { useAuthStore } from '@/lib/store';
import type { User } from '@/types';

function writeRegionSession(token: string) {
  setSession({
    token,
    home_api_base: 'https://bot.kazispace.ai',
    data_region: 'global',
    directory_version: BUNDLED_DIRECTORY.directory_version,
  });
}

function sampleUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    displayName: 'Ada',
    createdAt: '2026-08-17T00:00:00Z',
    updatedAt: '2026-08-17T00:00:00Z',
    ...overrides,
  };
}

// KAZI-1672 (issue 2, R1-5): login()/logout() wiring for the remembered-phone feature --
// no existing test exercised the auth store's login()/logout() at all before this.
describe('KAZI-1672 auth store: remembered phone', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });
  });

  it('login() remembers the signed-in user\'s phone', () => {
    writeRegionSession('tok-1');
    useAuthStore.getState().login('tok-1', sampleUser({ phone: '+77001234567' }));

    expect(getRememberedPhone()).toBe('+77001234567');
  });

  it('login() does not write a remembered phone when the user has none', () => {
    writeRegionSession('tok-2');
    useAuthStore.getState().login('tok-2', sampleUser({ phone: undefined }));

    expect(getRememberedPhone()).toBeNull();
  });

  it('logout() clears the remembered phone', () => {
    writeRegionSession('tok-3');
    useAuthStore.getState().login('tok-3', sampleUser({ phone: '+8613800000000' }));
    expect(getRememberedPhone()).toBe('+8613800000000');

    useAuthStore.getState().logout();

    expect(getRememberedPhone()).toBeNull();
  });

  it('repeated login() calls (e.g. session-resume on every page load) keep the remembered phone in step, not just the first call', () => {
    writeRegionSession('tok-4');
    const user = sampleUser({ phone: '+998901234567' });
    useAuthStore.getState().login('tok-4', user);
    useAuthStore.getState().login('tok-4', user);
    useAuthStore.getState().login('tok-4', user);

    expect(getRememberedPhone()).toBe('+998901234567');
  });

  it('login() clears any pending (mid-attempt) phone, separately from remembering it', () => {
    setPendingOtpPhone('+77009998877');
    expect(getPendingOtpPhone()).toBe('+77009998877');

    writeRegionSession('tok-5');
    useAuthStore.getState().login('tok-5', sampleUser({ phone: '+77009998877' }));

    expect(getPendingOtpPhone()).toBeNull();
    expect(getRememberedPhone()).toBe('+77009998877');
  });

  it('a session merely expiring (no logout()) does not clear the remembered phone', () => {
    writeRegionSession('tok-6');
    useAuthStore.getState().login('tok-6', sampleUser({ phone: '+77001112233' }));

    // Simulate a session expiring: authReady flips but isLoggedIn/user are cleared without
    // going through logout() (KAZI-577 R1's invalid-state guard on the login page covers
    // this exact shape -- token/isLoggedIn cleared, no explicit sign-out call).
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: true });

    expect(getRememberedPhone()).toBe('+77001112233');
  });
});
