/**
 * @vitest-environment jsdom
 *
 * KAZI-1600 (kazispace-ui Navigation 3.2.4, D61) — on desktop web the space list collapses when the user clicks
 * outside it or tabs out of it. Owen, 2026-12-04, quoted as written: "如果鼠标点击space列表之外的空间， 如对话空间，
 * space列表失去焦点时， 自动收回".
 */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { isOutsideSpaceList, SPACE_LIST_KEEP_ATTR, useDismissSpaceListOnOutside } from './space-list-dismiss';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function page() {
  document.body.innerHTML = `
    <nav ${SPACE_LIST_KEEP_ATTR}=""><button id="rail">rail</button></nav>
    <div id="list"><button id="row">space</button><button id="row2">space 2</button></div>
    <main id="chat"><textarea id="composer"></textarea></main>
    <div role="menu"><button id="menu-item">archive</button></div>
    <div role="dialog" aria-modal="true"><button id="dialog-btn">ok</button></div>`;
  const $ = (id: string) => document.getElementById(id)!;
  return { $, list: $('list') };
}

describe('isOutsideSpaceList', () => {
  it('the conversation, the composer and the page are outside', () => {
    const { $, list } = page();
    expect(isOutsideSpaceList($('chat'), list)).toBe(true);
    expect(isOutsideSpaceList($('composer'), list)).toBe(true);
    expect(isOutsideSpaceList(document.body, list)).toBe(true);
  });

  it('the list itself, the rail, menus and modal dialogs are not', () => {
    const { $, list } = page();
    expect(isOutsideSpaceList($('row'), list)).toBe(false);
    expect(isOutsideSpaceList($('rail'), list)).toBe(false);
    expect(isOutsideSpaceList($('menu-item'), list)).toBe(false);
    expect(isOutsideSpaceList($('dialog-btn'), list)).toBe(false);
  });

  it('no list or no target is never outside', () => {
    const { $, list } = page();
    expect(isOutsideSpaceList(null, list)).toBe(false);
    expect(isOutsideSpaceList($('chat'), null)).toBe(false);
  });
});

describe('useDismissSpaceListOnOutside', () => {
  let root: Root;
  let host: HTMLDivElement;
  const onDismiss = vi.fn();

  function Harness({ enabled }: { enabled: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useDismissSpaceListOnOutside(ref, enabled, onDismiss);
    return (
      <>
        <div ref={ref} data-testid="list">
          <button data-testid="row">space</button>
          <button data-testid="row2">space 2</button>
        </div>
        <main data-testid="chat">
          <textarea data-testid="composer" />
        </main>
        <nav {...{ [SPACE_LIST_KEEP_ATTR]: '' }}>
          <button data-testid="rail">rail</button>
        </nav>
      </>
    );
  }

  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const pointerDown = (el: Element) =>
    act(() => {
      el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
  const tab = (from: HTMLElement, to: HTMLElement) =>
    act(() => {
      from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      from.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }));
    });

  beforeEach(() => {
    onDismiss.mockClear();
    document.body.innerHTML = '';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  const render = (enabled = true) => act(() => root.render(<Harness enabled={enabled} />));

  it('a click in the conversation collapses the list', () => {
    render();
    pointerDown(q('chat'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('a click in the list or on the rail does not', () => {
    render();
    pointerDown(q('row'));
    pointerDown(q('rail'));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('Tab out of the list collapses it; Tab within it does not', () => {
    render();
    tab(q('row'), q('row2'));
    expect(onDismiss).not.toHaveBeenCalled();
    tab(q('row2'), q('composer'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('focus moved by the page, not by Tab, does not collapse it', () => {
    render();
    act(() => {
      q('row').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: q('composer') }));
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('nothing happens while it is not enabled (phones, or the list is not shown)', () => {
    render(false);
    pointerDown(q('chat'));
    tab(q('row'), q('composer'));
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
