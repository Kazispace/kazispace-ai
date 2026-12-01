/**
 * @vitest-environment jsdom
 *
 * KAZI-1556 (kazispace-ui Message bubble 0.4, D56). Owen, 2026-12-01: 「请扩大到80%。 且居中」; he chose
 * "AI 气泡居中，我的仍靠右" for every chat. A bubble is at most 80% of the screen width on a phone (80vw) and 80% of
 * the conversation column from 768px. The user's sits on the right with no avatar; the assistant's is centred, with
 * its avatar on the name line above and no tail corner.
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

describe('KAZI-1556: bubble width and alignment (D56)', () => {
  it("the user's bubble: on the right, at most 80%, no avatar", () => {
    act(() => root.render(<MessageBubble role="user" content="练习雅思写作" streamComplete />));
    expect(row().getAttribute('data-align')).toBe('end');
    expect(classes(row())).toEqual(expect.arrayContaining(['max-w-[80vw]', 'md:max-w-[80%]', 'self-end']));
    expect(classes(row())).not.toContain('max-w-[78%]');
    expect(container.querySelector('[data-testid="message-bubble-sender"]')).toBeNull();
    // No avatar circle anywhere in a user row.
    expect(container.querySelector('.rounded-full svg')).toBeNull();
  });

  it("the assistant's bubble: centred, at most 80%, avatar and name on one line above it", () => {
    act(() => root.render(<MessageBubble role="assistant" content="本题为 AI 仿真题。" streamComplete />));
    expect(row().getAttribute('data-align')).toBe('center');
    expect(classes(row())).toEqual(expect.arrayContaining(['max-w-[80vw]', 'md:max-w-[80%]', 'self-center']));
    expect(classes(row())).not.toContain('self-start');
    const sender = container.querySelector('[data-testid="message-bubble-sender"]')!;
    expect(sender).not.toBeNull();
    expect(sender.querySelector('svg')).not.toBeNull();
    expect(sender.textContent).toContain('Serík');
    // The name line comes before the bubble text.
    const text = Array.from(container.querySelectorAll('div')).find((d) => d.textContent === '本题为 AI 仿真题。')!;
    expect(sender.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A centred bubble has no tail pointing to one side (#343 R1, Message bubble 0.4).
    expect(container.innerHTML).not.toContain('rounded-bl-[4px]');
  });
});


// #343 R1: from 60 messages the lists are virtualized and each row gets a wrapper. It must stay a flex column, or
// align-self is ignored and every bubble sits on the left at full width.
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
