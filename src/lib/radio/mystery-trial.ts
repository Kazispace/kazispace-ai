/**
 * KAZI-1686 — the mystery-case trial: twelve listening pages hosted as plain files, outside the radio player.
 * A site shows the entry on its radio home only when its build was given the address of the pages' index
 * (`NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL`, an https URL). Unset, empty or not https: no entry.
 * The entry goes away when the cases move into the player; this file and the section go with it.
 */
export function mysteryTrialUrl(): string | null {
  const raw = (process.env.NEXT_PUBLIC_RADIO_MYSTERY_TRIAL_URL ?? '').trim();
  if (!raw) return null;
  try {
    return new URL(raw).protocol === 'https:' ? raw : null;
  } catch {
    return null;
  }
}
