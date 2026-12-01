/**
 * The wrapper Virtuoso puts around each chat row once a chat passes `*_CHAT_VIRTUALIZE_AFTER` messages.
 *
 * KAZI-1556 (kazispace-ui Message bubble 0.4, D56): it must be a flex column, like the static list. The bubble
 * row places itself with `align-self` (the user's at the end, the assistant's centred), and in a plain block
 * parent `align-self` is ignored, so every bubble would sit on the left at its full 80vw (#343 R1).
 */
export const CHAT_ROW_WRAPPER = 'flex flex-col';

export function chatVirtuosoRowClass(index: number, lastIndex: number, gap: 'pb-3' | 'pb-4'): string {
  return index < lastIndex ? `${CHAT_ROW_WRAPPER} ${gap}` : CHAT_ROW_WRAPPER;
}
