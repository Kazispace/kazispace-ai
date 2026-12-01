/**
 * @vitest-environment jsdom
 *
 * KAZI-1578. Owen, 2026-12-01, quoted as written: "the chat bubble corner radius be 16px". kazispace-ui Message
 * bubble: corner radius 16px (`radius.xl`); the user's bubble has one 4px corner at the bottom right.
 * ❌ Former: a hard-coded `rounded-[18px]`, while the `bubble` radius token (18px) went unused.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => 'zh',
}));

import { MessageBubble } from '@/components/clinic/message-bubble';
import tailwindConfig from '../../../tailwind.config';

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

const bubble = (text: string) =>
  Array.from(container.querySelectorAll('div')).find((d) => d.textContent === text && d.className.includes('px-4'))!;
const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);

describe('KAZI-1578: bubble corner radius 16px', () => {
  it('the bubble radius token is 16px', () => {
    const radius = (tailwindConfig.theme?.extend?.borderRadius ?? {}) as Record<string, string>;
    expect(radius.bubble).toBe('16px');
  });

  it("the assistant's bubble uses the token, with no hard-coded 18px", () => {
    act(() => root.render(<MessageBubble role="assistant" content="好的开头。" streamComplete />));
    expect(classes(bubble('好的开头。'))).toContain('rounded-bubble');
    expect(container.innerHTML).not.toContain('rounded-[18px]');
  });

  it("the user's bubble uses the token and keeps its 4px bottom-right corner", () => {
    act(() => root.render(<MessageBubble role="user" content="练习雅思写作" streamComplete />));
    expect(classes(bubble('练习雅思写作'))).toEqual(expect.arrayContaining(['rounded-bubble', 'rounded-br-[4px]']));
    expect(container.innerHTML).not.toContain('rounded-[18px]');
  });
});
