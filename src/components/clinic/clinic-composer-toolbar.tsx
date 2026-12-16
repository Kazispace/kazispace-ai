"use client";

/**
 * The Clinic composer's toolbar row (KAZI-675 card variant: one horizontally scrolling row).
 *
 * KAZI-1691: the starter's capability chips come first, the search controls after them. On a 360–375 px screen
 * the row has roughly 250–280 px; with the toggles first, a new user's chips would start mostly hidden behind
 * the fade (kazispace-ai #379 review C). The Deep Search pill also shrinks to its icon below `sm:`.
 *
 * Returns `null` when there is nothing to show: logged out (no prefs to write) and no starter.
 */
import { SearchPrefsToggles } from "@/components/chat/search-prefs-toggles";
import type { SpaceStarterConfig } from "@/lib/spaces/starter-prompts/types";

import { ClinicStarterCapabilityToolbar } from "./clinic-starter";

export function ClinicComposerToolbar({
  isLoggedIn,
  starterCfg,
  disabled,
}: {
  isLoggedIn: boolean;
  /** The starter's config while the starter is shown; `null` otherwise. */
  starterCfg: SpaceStarterConfig | null;
  disabled?: boolean;
}) {
  if (!isLoggedIn && !starterCfg) return null;
  return (
    <div className="flex w-max items-center gap-2" data-testid="clinic-composer-toolbar">
      {starterCfg ? <ClinicStarterCapabilityToolbar cfg={starterCfg} disabled={disabled} /> : null}
      {/* Renders nothing when logged out. */}
      <SearchPrefsToggles disabled={disabled} />
    </div>
  );
}
