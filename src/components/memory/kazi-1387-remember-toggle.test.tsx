/**
 * @vitest-environment jsdom
 *
 * KAZI-1387 (kazispace-ui `docs/patterns/my-memory.md` 0.7, "Remember my last live session"): the second switch in
 * About you, drawn only when the settings answer has `live_room_remember_last`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMemorySettings: vi.fn(),
  putMemorySettings: vi.fn(),
  putLiveRoomRemember: vi.fn(),
  listMemory: vi.fn(),
  correctMemory: vi.fn(),
  deleteMemory: vi.fn(),
  restoreMemory: vi.fn(),
}));
const site = vi.hoisted(() => ({ china: false as boolean | null }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/en/memory' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/china-site', async (orig) => ({
  ...(await orig<typeof import('@/lib/china-site')>()),
  useChinaSite: () => site.china,
}));
vi.mock('@/lib/memory/api', async (orig) => ({ ...(await orig<typeof import('@/lib/memory/api')>()), ...api }));
vi.mock('@/hooks/use-english-ability', () => ({
  useEnglishAbility: () => ({ state: { kind: 'unavailable' }, refetch: vi.fn() }),
}));
vi.mock('@/lib/fun-listening/api', () => ({
  getFunListeningStats: () => Promise.resolve({ success: false, status: 404 }),
}));
vi.mock('@/lib/scenario/api', () => ({
  getLatestScenarioRecord: () => Promise.resolve({ success: false, status: 404 }),
}));

import { MyMemory } from '@/components/memory/my-memory';
import { MEMORY_ATTRIBUTES, MEMORY_CATEGORIES, groupByCategory } from '@/lib/memory/api';
import { useUIStore } from '@/lib/store';
import type { MemoryEntry } from '@/types/memory';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
const OFF = { success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND' };
const DOWN = { success: false, status: 503, errorCode: 'memory_unavailable' };
const FEATURE_OFF = { success: false, status: 409, errorCode: 'feature_off' };

const item = (id: string, category: string, attribute: string): MemoryEntry => ({
  id,
  text: `text ${id}`,
  category,
  attribute,
  status: 'active',
  updated_at: '2026-12-29T00:00:00Z',
});
const LAST = item('r1', 'recent', 'last_live_room');
const WORK = item('m1', 'work', 'job_title');

let container: HTMLDivElement;
let root: Root;
const q = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const qa = (testId: string) => Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};
const render = async () => {
  act(() => root.render(<MyMemory locale="en" />));
  await settle();
};
const click = async (el: Element) => {
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await settle();
};
const remember = () => q('my-memory-remember-switch') as HTMLButtonElement | null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  site.china = false;
  api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: true, live_room_remember_last: true }));
  api.listMemory.mockImplementation((status: string) =>
    Promise.resolve(ok({ items: status === 'active' ? [WORK, LAST] : [], next_cursor: null }))
  );
  useUIStore.setState({ toast: null });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the Live Room switch (my-memory.md 0.7)', () => {
  it('is not drawn when the settings answer has no live_room_remember_last', async () => {
    api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: true }));
    await render();
    expect(q('my-memory-switch')).not.toBeNull();
    expect(q('my-memory-remember-row')).toBeNull();
    expect(document.body.textContent).not.toContain('remember.switch');
  });

  it('is drawn under the first switch with the answer\'s value, label and line (international site)', async () => {
    await render();
    expect(remember()!.getAttribute('aria-checked')).toBe('true');
    expect(remember()!.disabled).toBe(false);
    const row = q('my-memory-remember-row')!;
    expect(row.textContent).toContain('radio.live.remember.switch');
    expect(row.textContent).toContain('radio.live.remember.hint');
    expect(q('my-memory-remember-needs-main')).toBeNull();
  });

  it('reads Buddy Dialogue\'s copy on the China site, and while the site is not known (D71)', async () => {
    for (const china of [true, null]) {
      site.china = china;
      await render();
      const text = q('my-memory-remember-row')!.textContent!;
      expect(text).toContain('buddy.remember.switch');
      expect(text).not.toContain('radio.');
    }
  });

  it('stays usable while the first switch is off, with the line saying nothing new is remembered', async () => {
    api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: false, live_room_remember_last: true }));
    await render();
    expect(remember()!.disabled).toBe(false);
    expect(q('my-memory-remember-needs-main')!.textContent).toBe('mine.memory.rememberNeedsMain');
  });

  it('saves at once with live_room_remember_last alone', async () => {
    api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: true, live_room_remember_last: false }));
    api.putLiveRoomRemember.mockResolvedValue(ok({ memory_enabled: true, live_room_remember_last: true }));
    await render();
    await click(remember()!);
    expect(api.putLiveRoomRemember).toHaveBeenCalledWith(true);
    expect(api.putMemorySettings).not.toHaveBeenCalled();
    expect(remember()!.getAttribute('aria-checked')).toBe('true');
  });

  it('sends {"live_room_remember_last": …} and nothing else in the PUT body', async () => {
    const real = await vi.importActual<typeof import('@/lib/memory/api')>('@/lib/memory/api');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ memory_enabled: true, live_room_remember_last: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const prev = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      await real.putLiveRoomRemember(false);
    } finally {
      globalThis.fetch = prev;
    }
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/v1/me/memory/settings'));
    expect(call, 'a request to the settings path').toBeTruthy();
    const init = call![1] as RequestInit;
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual({ live_room_remember_last: false });
  });

  it('turning it off reads both lists again, so the remembered session leaves the list', async () => {
    api.putLiveRoomRemember.mockResolvedValue(ok({ memory_enabled: true, live_room_remember_last: false }));
    await render();
    expect(q('my-memory-group-recent')).not.toBeNull();
    api.listMemory.mockClear();
    api.listMemory.mockImplementation((status: string) =>
      Promise.resolve(ok({ items: status === 'active' ? [WORK] : [], next_cursor: null }))
    );
    await click(remember()!);
    expect(api.putLiveRoomRemember).toHaveBeenCalledWith(false);
    expect(api.listMemory.mock.calls).toEqual(expect.arrayContaining([['active', null], ['archived', null]]));
    expect(q('my-memory-group-recent')).toBeNull();
    expect(qa('my-memory-item')).toHaveLength(1);
    expect(remember()!.getAttribute('aria-checked')).toBe('false');
  });

  it('turning it on reads no list again', async () => {
    api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: true, live_room_remember_last: false }));
    api.putLiveRoomRemember.mockResolvedValue(ok({ memory_enabled: true, live_room_remember_last: true }));
    await render();
    api.listMemory.mockClear();
    await click(remember()!);
    expect(api.listMemory).not.toHaveBeenCalled();
  });

  it('409 feature_off removes it, with no toast', async () => {
    api.putLiveRoomRemember.mockResolvedValue(FEATURE_OFF);
    await render();
    await click(remember()!);
    expect(q('my-memory-remember-row')).toBeNull();
    expect(q('my-memory-switch')).not.toBeNull();
    expect(useUIStore.getState().toast).toBeNull();
  });

  it('an answer without the key removes it too, with no toast', async () => {
    api.putLiveRoomRemember.mockResolvedValue(ok({ memory_enabled: true }));
    await render();
    await click(remember()!);
    expect(q('my-memory-remember-row')).toBeNull();
    expect(useUIStore.getState().toast).toBeNull();
  });

  it('any other failure puts it back with a toast', async () => {
    api.putLiveRoomRemember.mockResolvedValue(DOWN);
    await render();
    api.listMemory.mockClear();
    await click(remember()!);
    expect(remember()!.getAttribute('aria-checked')).toBe('true');
    expect(useUIStore.getState().toast).toEqual({ message: 'mine.memory.actionFailed', type: 'error' });
    expect(api.listMemory).not.toHaveBeenCalled();
  });

  it('a plain 404 is "memory not available", as for any memory call', async () => {
    api.putLiveRoomRemember.mockResolvedValue(OFF);
    await render();
    await click(remember()!);
    expect(q('my-memory-unavailable')).not.toBeNull();
  });

  it('the first switch\'s answer updates it, and removes it when the key is gone', async () => {
    api.putMemorySettings.mockResolvedValue(ok({ memory_enabled: false, live_room_remember_last: true }));
    await render();
    await click(q('my-memory-switch')!);
    expect(q('my-memory-remember-needs-main')).not.toBeNull();
    api.putMemorySettings.mockResolvedValue(ok({ memory_enabled: true }));
    await click(q('my-memory-switch')!);
    expect(q('my-memory-remember-row')).toBeNull();
  });
});

describe('the remembered session in the list', () => {
  it('has its own group, before Other, with the attribute label', async () => {
    expect(MEMORY_CATEGORIES.indexOf('recent')).toBe(MEMORY_CATEGORIES.indexOf('other') - 1);
    expect(MEMORY_ATTRIBUTES.has('last_live_room')).toBe(true);
    expect(groupByCategory([LAST, item('x', 'mystery', 'y')]).map((g) => g.category)).toEqual(['recent', 'other']);
    await render();
    const group = q('my-memory-group-recent')!;
    expect(group.textContent).toContain('mine.memory.category.recent');
    expect(group.querySelector('[data-testid="my-memory-attribute"]')!.textContent).toBe('mine.memory.attribute.last_live_room');
  });

  it('has copy for the switch and the new labels in English and Chinese', () => {
    for (const msgs of [en, zh] as unknown as Record<string, Record<string, Record<string, unknown>>>[]) {
      const mem = msgs.mine.memory as { rememberNeedsMain: string; category: Record<string, string>; attribute: Record<string, string> };
      expect(mem.rememberNeedsMain).toBeTruthy();
      expect(mem.category.recent).toBeTruthy();
      expect(mem.attribute.last_live_room).toBeTruthy();
      const live = (msgs.radio.live as { remember: { switch: string; hint: string } }).remember;
      const buddy = (msgs.buddy as { remember: { switch: string; hint: string } }).remember;
      for (const v of [live.switch, live.hint, buddy.switch, buddy.hint]) expect(v).toBeTruthy();
    }
    // D71: the China site's copy names no host
    expect(zh.buddy.remember.hint).not.toMatch(/主播|电台|节目/);
    expect(en.buddy.remember.hint).not.toMatch(/\bhost\b|radio|\bshow\b/i);
  });
});
