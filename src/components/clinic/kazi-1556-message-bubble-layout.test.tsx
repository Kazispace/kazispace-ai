/**
 * @vitest-environment jsdom
 *
 * KAZI-1556 (kazispace-ui Message bubble 0.5, D56/D57). Owen, 2026-12-01: 「请扩大到80%。 且居中」; he chose
 * "AI 气泡居中，我的仍靠右" for every chat. Then (D57, 2026-12-01): 「整体宽度变成屏幕的85%」 and 「头像+serik 靠左。
 * 气泡居中」. A bubble is at most 85% of the screen width on a phone (85vw) and 85% of the conversation column from
 * 768px. The user's sits on the right with no avatar. An assistant row spans the column: the avatar and name sit at
 * its left edge, and the bubble is centred on its own, with no tail corner.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => 'zh',
}));

import { MessageBubble } from '@/components/clinic/message-bubble';
import { CHAT_ROW_WRAPPER, chatVirtuosoRowClass } from '@/lib/chat/virtuoso-row-class';
import { hubMessageItemClass } from '@/components/chat/hub-message-virtuoso';

let container: HTMLDivElement;
let root: Root;
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const row = () => container.querySelector('[data-testid="message-bubble-row"]') as HTMLElement;
const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);

describe('KAZI-1556: bubble width and alignment (D56, D57)', () => {
  it("the user's bubble: on the right, at most 85%, no avatar", () => {
    act(() => root.render(<MessageBubble role="user" content="练习雅思写作" streamComplete />));
    expect(row().getAttribute('data-align')).toBe('end');
    expect(classes(row())).toEqual(expect.arrayContaining(['max-w-[85vw]', 'md:max-w-[85%]', 'self-end']));
    expect(classes(row())).not.toContain('max-w-[80vw]');
    expect(container.querySelector('[data-testid="message-bubble-sender"]')).toBeNull();
    // No avatar circle anywhere in a user row.
    expect(container.querySelector('.rounded-full svg')).toBeNull();
  });

  it("the assistant's row: sender line at the column's left, bubble centred at most 85% (D57)", () => {
    act(() => root.render(<MessageBubble role="assistant" content="本题为 AI 仿真题。" streamComplete />));
    expect(row().getAttribute('data-align')).toBe('center');
    // The row spans the column, so the sender line can sit at its left edge…
    expect(classes(row())).toEqual(expect.arrayContaining(['w-full', 'self-stretch']));
    expect(classes(row())).not.toContain('self-start');
    const sender = container.querySelector('[data-testid="message-bubble-sender"]')!;
    expect(classes(sender)).not.toContain('self-center');
    // …and the bubble is centred on its own, at most 85% of the screen.
    const body = container.querySelector('[data-testid="message-bubble-body"]')!;
    expect(classes(body)).toEqual(expect.arrayContaining(['self-center', 'w-full', 'max-w-[85vw]', 'md:max-w-[85%]', 'items-start']));
    expect(body.contains(sender)).toBe(false);
    expect(sender).not.toBeNull();
    expect(sender.querySelector('svg')).not.toBeNull();
    expect(sender.textContent).toContain('Serík');
    // The name line comes before the bubble text.
    const text = Array.from(container.querySelectorAll('div')).find((d) => d.textContent === '本题为 AI 仿真题。')!;
    expect(sender.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A centred bubble has no tail pointing to one side (#343 R1, Message bubble 0.4–0.5).
    expect(container.innerHTML).not.toContain('rounded-bl-[4px]');
  });
});


// #343 R1: from 60 messages the lists are virtualized and each row gets a wrapper. It must stay a flex column, or
// align-self is ignored and every bubble sits on the left at full width.
// ❌ Former (#344 R1): a reply with job cards laid its cards out in their own wider 92% row.
// ✅ KAZI-1560: job cards are no longer rendered; the reply is laid out like any other.
describe('KAZI-1556: a reply that carries job cards (D57, #344 R1; KAZI-1560)', () => {
  it('has the same sender line at the column edge and centred bubble, and renders no cards', () => {
    const cards = [{ type: 'job', job_id: 'j1', title: 'Data analyst', company: 'Bank' }];
    act(() => root.render(<MessageBubble role="assistant" content="三个岗位：" streamComplete cards={cards} />));
    expect(classes(row())).toEqual(expect.arrayContaining(['w-full', 'self-stretch']));
    expect(classes(row())).not.toContain('max-w-[92%]');
    const sender = container.querySelector('[data-testid="message-bubble-sender"]')!;
    const body = container.querySelector('[data-testid="message-bubble-body"]')!;
    expect(body.contains(sender)).toBe(false);
    expect(classes(body)).toEqual(expect.arrayContaining(['self-center', 'max-w-[85vw]']));
    // Nothing between the row and the sender line narrows it.
    for (let el = sender.parentElement; el && el !== row(); el = el.parentElement) expect(classes(el)).not.toContain('max-w-[85%]');
    expect(container.querySelector('.max-w-\\[92\\%\\]')).toBeNull();
    expect(container.textContent).not.toContain('Data analyst');
  });
});

describe('KAZI-1556: the virtualized row wrapper is a flex column', () => {
  const isFlexColumn = (c: string | undefined) => !!c && c.split(/\s+/).includes('flex') && c.split(/\s+/).includes('flex-col');
  it('Space and Clinic rows, last row included', () => {
    expect(CHAT_ROW_WRAPPER).toBe('flex flex-col');
    for (const gap of ['pb-3', 'pb-4'] as const) {
      expect(isFlexColumn(chatVirtuosoRowClass(0, 5, gap))).toBe(true);
      expect(chatVirtuosoRowClass(0, 5, gap)).toContain(gap);
      expect(isFlexColumn(chatVirtuosoRowClass(5, 5, gap))).toBe(true);
    }
  });
  it('Hub rows, inside and outside the column', () => {
    for (const constrain of [true, false]) for (const i of [0, 3, 5]) expect(isFlexColumn(hubMessageItemClass(i, 5, constrain))).toBe(true);
  });
});
