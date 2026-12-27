/**
 * @vitest-environment jsdom
 *
 * KAZI-1792 (kazispace-ui `docs/patterns/my-memory.md` 0.1, D82): the My memory row in Me and its screen.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMemorySettings: vi.fn(),
  putMemorySettings: vi.fn(),
  listMemory: vi.fn(),
  correctMemory: vi.fn(),
  deleteMemory: vi.fn(),
  restoreMemory: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/en/memory' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/memory/api', async (orig) => ({ ...(await orig<typeof import('@/lib/memory/api')>()), ...api }));
// KAZI-1800: the two read-only sections above About you are covered in kazi-1800-memory-sections.test.tsx; here
// they are switched off so these tests stay about About you.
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
import { MyMemoryRow } from '@/components/memory/my-memory-row';
import { MEMORY_ATTRIBUTES, MEMORY_CATEGORIES, groupByCategory, isMemoryGone, isMemoryOff } from '@/lib/memory/api';
import { useUIStore } from '@/lib/store';
import { isTopLevelScreen, resolveTopLevelDestination } from '@/lib/top-level-nav';
import type { MemoryEntry, MemoryStatus } from '@/types/memory';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
/** What `apiRequest` makes of the server's plain `404 {"detail": "Not Found"}`. */
const OFF = { success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND' };
const GONE = { success: false, status: 404, errorCode: 'memory_not_found' };
const DOWN = { success: false, status: 503, errorCode: 'memory_unavailable' };

const item = (id: string, category: string, attribute: string, status: MemoryStatus = 'active'): MemoryEntry => ({
  id,
  text: `text ${id}`,
  category,
  attribute,
  status,
  updated_at: '2026-12-26T00:00:00Z',
});
const ACTIVE = [item('m1', 'work', 'job_title'), item('m2', 'identity', 'name'), item('m3', 'mystery', 'whatever')];
const ARCHIVED = [item('a1', 'interest', 'hobby', 'archived')];

let container: HTMLDivElement;
let root: Root;
const q = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const qa = (testId: string) => Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};
const render = async (node: React.ReactNode) => {
  act(() => root.render(node));
  await settle();
};
const click = async (el: Element) => {
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await settle();
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  router.replace.mockReset();
  api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: true }));
  api.listMemory.mockImplementation((status: string) =>
    Promise.resolve(ok({ items: status === 'active' ? ACTIVE : ARCHIVED, next_cursor: null }))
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

describe('the API helpers', () => {
  it('tells "not available" (plain 404) from "item gone" (memory_not_found)', () => {
    expect(isMemoryOff(OFF)).toBe(true);
    expect(isMemoryOff(GONE)).toBe(false);
    expect(isMemoryOff(DOWN)).toBe(false);
    expect(isMemoryGone(GONE)).toBe(true);
    expect(isMemoryGone(OFF)).toBe(false);
  });

  it('groups by category in the fixed order, unknown categories under other, empty groups left out', () => {
    const groups = groupByCategory(ACTIVE);
    expect(groups.map((g) => g.category)).toEqual(['identity', 'work', 'other']);
    expect(groups[2].items.map((i) => i.id)).toEqual(['m3']);
  });

  it('has a copy key for every category and attribute, in English and Chinese', () => {
    for (const msgs of [en, zh]) {
      const mem = (msgs as unknown as { mine: { memory: Record<string, Record<string, string>> } }).mine.memory;
      for (const c of MEMORY_CATEGORIES) expect(mem.category[c], c).toBeTruthy();
      for (const a of Array.from(MEMORY_ATTRIBUTES)) expect(mem.attribute[a], a).toBeTruthy();
      expect(Object.keys(mem.attribute).sort()).toEqual(Array.from(MEMORY_ATTRIBUTES).sort());
    }
  });
});

describe('the My memory row in Me', () => {
  it('shows On or Off from the switch', async () => {
    api.getMemorySettings.mockResolvedValue(ok({ memory_enabled: false }));
    await render(<MyMemoryRow locale="en" authenticated />);
    expect(q('me-my-memory-row')!.getAttribute('href')).toBe('/en/memory');
    expect(q('me-my-memory-value')!.textContent).toBe('mine.memory.off');
  });

  it('shows with no value on a plain 404 and on 503 (KAZI-1800: the row always shows)', async () => {
    api.getMemorySettings.mockResolvedValue(OFF);
    await render(<MyMemoryRow locale="en" authenticated />);
    expect(q('me-my-memory-row')).not.toBeNull();
    expect(q('me-my-memory-value')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    api.getMemorySettings.mockResolvedValue(DOWN);
    await render(<MyMemoryRow locale="en" authenticated />);
    expect(q('me-my-memory-row')).not.toBeNull();
    expect(q('me-my-memory-value')).toBeNull();
  });

  it('asks nothing for a signed-out user', async () => {
    await render(<MyMemoryRow locale="en" authenticated={false} />);
    expect(api.getMemorySettings).not.toHaveBeenCalled();
    expect(q('me-my-memory-row')).toBeNull();
  });
});

describe('the My memory screen', () => {
  it('lists what is in use grouped by kind, with a label only for a known attribute', async () => {
    await render(<MyMemory locale="en" />);
    expect(api.listMemory).toHaveBeenCalledWith('active', null);
    expect(qa('my-memory-item')).toHaveLength(3);
    expect(q('my-memory-group-identity')!.textContent).toContain('mine.memory.attribute.name');
    expect(q('my-memory-group-other')!.textContent).not.toContain('whatever');
    expect(q('my-memory-group-other')!.querySelector('[data-testid="my-memory-attribute"]')).toBeNull();
  });

  it('has no tabs; paused items are one collapsed row with their count, expanding to Restore and Delete (0.4)', async () => {
    await render(<MyMemory locale="en" />);
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    expect(api.listMemory).toHaveBeenCalledWith('active', null);
    expect(api.listMemory).toHaveBeenCalledWith('archived', null);
    const row = q('my-memory-paused-row')!;
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(row.textContent).toBe('mine.memory.paused.row');
    expect(q('my-memory-restore')).toBeNull();
    expect(qa('my-memory-item')).toHaveLength(3);
    await click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(q('my-memory-paused-hint')!.textContent).toBe('mine.memory.paused.hint');
    const paused = q('my-memory-panel-archived')!;
    expect(paused.querySelector('[data-testid="my-memory-restore"]')).not.toBeNull();
    expect(paused.querySelector('[data-testid="my-memory-correct"]')).toBeNull();
    expect(paused.querySelector('[data-testid="my-memory-delete"]')).not.toBeNull();
    await click(row);
    expect(q('my-memory-panel-archived')).toBeNull();
  });

  it('shows no paused row when nothing is paused, or when the paused list cannot load', async () => {
    api.listMemory.mockImplementation((status: string) =>
      Promise.resolve(status === 'archived' ? ok({ items: [], next_cursor: null }) : ok({ items: ACTIVE, next_cursor: null })),
    );
    await render(<MyMemory locale="en" />);
    expect(q('my-memory-paused')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    api.listMemory.mockImplementation((status: string) =>
      Promise.resolve(status === 'archived' ? DOWN : ok({ items: ACTIVE, next_cursor: null })),
    );
    await render(<MyMemory locale="en" />);
    expect(q('my-memory-paused')).toBeNull();
    expect(q('my-memory-list-error')).toBeNull();
    expect(qa('my-memory-item')).toHaveLength(3);
  });

  it('the switch saves at once and goes back with a toast if saving fails', async () => {
    api.putMemorySettings.mockResolvedValue(ok({ memory_enabled: false }));
    await render(<MyMemory locale="en" />);
    await click(q('my-memory-switch')!);
    expect(api.putMemorySettings).toHaveBeenCalledWith(false);
    expect(q('my-memory-switch')!.getAttribute('aria-checked')).toBe('false');
    api.putMemorySettings.mockResolvedValue(DOWN);
    await click(q('my-memory-switch')!);
    expect(q('my-memory-switch')!.getAttribute('aria-checked')).toBe('false');
    expect(useUIStore.getState().toast).toEqual({ message: 'mine.memory.actionFailed', type: 'error' });
  });

  it('Correct sends the trimmed text and replaces the row with the answer (a new id)', async () => {
    api.correctMemory.mockResolvedValue(ok({ ...ACTIVE[0], id: 'm1b', text: 'doctor' }));
    await render(<MyMemory locale="en" />);
    await click(qa('my-memory-correct')[1]); // the work group comes after identity
    const input = q('my-memory-correct-input') as HTMLTextAreaElement;
    expect(input.value).toBe('text m1');
    expect((q('my-memory-correct-save') as HTMLButtonElement).disabled).toBe(true);
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(input, '  doctor  ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(q('my-memory-correct-save')!);
    expect(api.correctMemory).toHaveBeenCalledWith('m1', 'doctor');
    expect(q('my-memory-group-work')!.textContent).toContain('doctor');
  });

  it('Delete asks first, removes the row and shows a toast', async () => {
    api.deleteMemory.mockResolvedValue(ok({ deleted: 1 }));
    await render(<MyMemory locale="en" />);
    await click(qa('my-memory-delete')[0]);
    expect(api.deleteMemory).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('mine.memory.deleteConfirm');
    const confirm = Array.from(document.querySelectorAll('[role="dialog"] button')).find(
      (b) => b.textContent === 'mine.memory.delete'
    )!;
    await click(confirm);
    expect(api.deleteMemory).toHaveBeenCalledWith('m2');
    expect(qa('my-memory-item')).toHaveLength(2);
    expect(useUIStore.getState().toast).toEqual({ message: 'mine.memory.deleted', type: 'info' });
  });

  it('an item already gone (memory_not_found) leaves the list with no error', async () => {
    api.restoreMemory.mockResolvedValue(GONE);
    await render(<MyMemory locale="en" />);
    await click(q('my-memory-paused-row')!);
    await click(q('my-memory-restore')!);
    expect(q('my-memory-paused')).toBeNull(); // the only paused item is gone, so the row goes too
    expect(qa('my-memory-item')).toHaveLength(3);
    expect(useUIStore.getState().toast).toBeNull();
  });

  it('Restore reads both lists again', async () => {
    api.restoreMemory.mockResolvedValue(ok({ ...ARCHIVED[0], status: 'active' }));
    await render(<MyMemory locale="en" />);
    await click(q('my-memory-paused-row')!);
    api.listMemory.mockClear();
    let answer: (v: unknown) => void = () => {};
    api.listMemory.mockImplementation(() => new Promise((r) => (answer = r)));
    await click(q('my-memory-restore')!);
    expect(api.listMemory.mock.calls).toEqual(expect.arrayContaining([['active', null], ['archived', null]]));
    // while the lists are read again, the row stays expanded with its items (no flash, focus kept)
    expect(q('my-memory-paused-row')!.getAttribute('aria-expanded')).toBe('true');
    expect(q('my-memory-panel-archived')!.querySelector('[data-testid="my-memory-restore"]')).not.toBeNull();
    expect(q('my-memory-loading')).toBeNull();
    answer(ok({ items: [], next_cursor: null }));
  });

  it('Show more reads the next page with the cursor and adds it below', async () => {
    api.listMemory.mockResolvedValueOnce(ok({ items: [ACTIVE[0]], next_cursor: 'c2' }));
    await render(<MyMemory locale="en" />);
    api.listMemory.mockResolvedValueOnce(ok({ items: [ACTIVE[1]], next_cursor: null }));
    await click(q('my-memory-show-more')!);
    expect(api.listMemory).toHaveBeenLastCalledWith('active', 'c2');
    expect(qa('my-memory-item')).toHaveLength(2);
    expect(q('my-memory-show-more')).toBeNull();
  });

  it('a list that cannot load shows the inline error; the switch still works', async () => {
    api.listMemory.mockResolvedValue(DOWN);
    await render(<MyMemory locale="en" />);
    expect(q('my-memory-list-error')).not.toBeNull();
    expect((q('my-memory-switch') as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the empty state of an empty in-use list', async () => {
    api.listMemory.mockResolvedValue(ok({ items: [], next_cursor: null }));
    await render(<MyMemory locale="en" />);
    expect(q('my-memory-empty')!.textContent).toBe('mine.memory.empty.active');
  });

  it('a plain 404 stays on the screen, says it cannot load, and Try again reads again (no silent leave)', async () => {
    api.listMemory.mockResolvedValue(OFF);
    await render(<MyMemory locale="en" />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(q('my-memory-unavailable')!.textContent).toContain('mine.memory.about.unavailable');
    expect(q('my-memory-switch')).toBeNull();
    // KAZI-1800: only About you is affected; its heading and the screen's other sections stay.
    expect(q('my-memory-about')!.textContent).toContain('mine.memory.about.title');
    expect(q('my-memory-footprint')).not.toBeNull();
    api.listMemory.mockImplementation((status: string) =>
      Promise.resolve(ok({ items: status === 'active' ? ACTIVE : ARCHIVED, next_cursor: null }))
    );
    await click(q('my-memory-unavailable')!.querySelector('button')!);
    expect(q('my-memory-unavailable')).toBeNull();
    expect(qa('my-memory-item')).toHaveLength(3);
  });

  it('is a Me sub-screen: Me is current and the tab bar hides', () => {
    expect(resolveTopLevelDestination('/en/memory', 'en')).toBe('me');
    expect(isTopLevelScreen('/en/memory', 'en')).toBe(false);
  });

  it('never sends a correction that is empty, unchanged or too long', async () => {
    await render(<MyMemory locale="en" />);
    await click(qa('my-memory-correct')[0]);
    const save = q('my-memory-correct-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect((q('my-memory-correct-input') as HTMLTextAreaElement).maxLength).toBe(300);
    await click(save);
    expect(api.correctMemory).not.toHaveBeenCalled();
  });


  it('the Correct dialog takes focus and closes on Escape', async () => {
    await render(<MyMemory locale="en" />);
    await click(qa('my-memory-correct')[0]);
    expect(document.activeElement).toBe(q('my-memory-correct-input'));
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await settle();
    expect(q('my-memory-correct-dialog')).toBeNull();
  });
});
