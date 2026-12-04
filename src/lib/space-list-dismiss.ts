'use client';

/**
 * KAZI-1600 (kazispace-ui Navigation 3.2.4, D61): on desktop web the space list collapses when the user clicks
 * outside it or moves keyboard focus out of it with Tab. Owen, 2026-12-04, quoted as written: "如果鼠标点击space列表之外
 * 的空间， 如对话空间， space列表失去焦点时， 自动收回".
 *
 * "Outside" excludes:
 * - the list itself;
 * - anything marked with {@link SPACE_LIST_KEEP_ATTR} (the icon rail: its own buttons open, switch and collapse the
 *   panel, so a click there must not also collapse it first);
 * - menus and modal dialogs, which the list opens and which may be rendered elsewhere in the page (row actions,
 *   the new-space template picker, confirm dialogs).
 */
import { useEffect, type RefObject } from 'react';

export const SPACE_LIST_KEEP_ATTR = 'data-space-list-keep';

const KEEP_SELECTOR = `[${SPACE_LIST_KEEP_ATTR}], [aria-modal="true"], [role="menu"]`;

export function isOutsideSpaceList(target: EventTarget | null, list: Element | null): boolean {
  if (!list || !target || !(target instanceof Element)) return false;
  if (list.contains(target)) return false;
  return target.closest(KEEP_SELECTOR) === null;
}

/**
 * While `enabled`, calls `onDismiss` when the user clicks outside `listRef`, or when Tab moves focus from inside it
 * to outside it. Focus moved by the page itself (for example a composer focusing after navigation) does not collapse
 * the list: only the user's Tab does.
 *
 * The click itself still does what it was for. On desktop the list is a column in the page flow, so collapsing it
 * moves the content beside it. Collapsing on `pointerdown` moved the button under the pointer before `pointerup`,
 * and the browser then sent the `click` to their common ancestor, not to the button (kazispace-ai #357 review R1).
 * ❌ Former: collapse on `pointerdown`. ✅ Now: collapse on the `click` that follows a `pointerdown` outside the
 * list, after the click has been dispatched to its target. A press that starts in the list and ends outside it
 * (a text selection dragged out) does not collapse it.
 */
export function useDismissSpaceListOnOutside(
  listRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onDismiss: () => void
): void {
  useEffect(() => {
    const list = listRef.current;
    if (!enabled || !list) return;
    let tabbing = false;
    let downOutside = false;

    const onPointerDown = (e: PointerEvent) => {
      downOutside = isOutsideSpaceList(e.target, listRef.current);
    };
    const onClick = (e: MouseEvent) => {
      const armed = downOutside;
      downOutside = false;
      if (armed && isOutsideSpaceList(e.target, listRef.current)) onDismiss();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbing = true;
    };
    // Focus moves on keydown, so by keyup a Tab that moved focus out has been seen. A Tab that moved nothing (the
    // last focusable element, or a handler that prevented it) must not leave the flag set for a later focus move.
    const onKeyUp = () => {
      tabbing = false;
    };
    const onFocusOut = (e: FocusEvent) => {
      const byTab = tabbing;
      tabbing = false;
      if (byTab && isOutsideSpaceList(e.relatedTarget, listRef.current)) onDismiss();
    };

    // Capture: a handler that stops propagation further down must not keep the list open. On `click` the event has
    // already been dispatched to its target's path, so collapsing here cannot redirect it.
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick, true);
    list.addEventListener('keydown', onKeyDown);
    list.addEventListener('keyup', onKeyUp);
    list.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
      list.removeEventListener('keydown', onKeyDown);
      list.removeEventListener('keyup', onKeyUp);
      list.removeEventListener('focusout', onFocusOut);
    };
  }, [enabled, listRef, onDismiss]);
}
