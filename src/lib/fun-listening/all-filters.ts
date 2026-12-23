/**
 * All's two filters (KAZI-1737; kazispace-ui easy-listening.md, "All"): kept while the user is in
 * Listening, not on the device. For you's "See all" sets the kind and puts the level back at "All".
 *
 * Held in memory for the page's life; a reload starts from "All" and "All" again.
 */
import type { FunListeningBand, FunListeningPracticeKind } from '@/types/fun-listening';

export interface ListeningAllFilters {
  kind: FunListeningPracticeKind | null;
  band: FunListeningBand | null;
}

let filters: ListeningAllFilters = { kind: null, band: null };

export function readAllFilters(): ListeningAllFilters {
  return filters;
}

export function writeAllFilters(next: ListeningAllFilters): void {
  filters = next;
}

/** Both filters back at "All" (tests; leaving Listening). */
export function resetAllFilters(): void {
  filters = { kind: null, band: null };
}
