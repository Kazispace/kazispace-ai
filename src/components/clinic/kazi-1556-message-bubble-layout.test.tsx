/**
 * @vitest-environment jsdom
 *
 * KAZI-1556 (kazispace-ui Message bubble 0.4, D56). Owen, 2026-12-01: 「请扩大到80%。 且居中」; he chose
 * "AI 气泡居中，我的仍靠右" for every chat. A bubble is at most 80% of the conversation column; the user's sits on
 * the right with no avatar (80% of the screen on a phone: 80vw; from 768px, 80% of the column); the assistant's is centred, with its avatar on the name line above.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => 'zh',
}));

import { MessageBubble } from '@/components/clinic/message-bubble';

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
  });
});
