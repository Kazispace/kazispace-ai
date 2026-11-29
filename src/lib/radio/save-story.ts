/**
 * KAZI-1513 (#322 review R1 ②): which story a save was started from, for the player's cover.
 *
 * The player's own answers (`GET saves/{id}`, a turn) carry no story id, and a story just started from its card is
 * not in the cached radio home's `continue_listening` yet, so the player could not find its cover. The radio home
 * records the pair when it starts a story; the player looks the story up in `home.stories`. Kept in memory only:
 * after a reload the home's `continue_listening` has the save (with its `cover_url`), and anything else falls back
 * to the gradient, which is the safe side.
 */
const storyOfSave = new Map<string, string>();

export function rememberSaveStory(saveId: string, storyId: string): void {
  storyOfSave.set(saveId, storyId);
}

export function storyOfRadioSave(saveId: string): string | null {
  return storyOfSave.get(saveId) ?? null;
}
