/**
 * Listening's addresses and what the device remembers (KAZI-1737; kazispace-ui D72, easy-listening.md,
 * "Ways in", "Row of tabs" and "Header").
 *
 * Listening lives under `/listening`. Its practice tabs are `/listening/for-you`, `/listening/all` and
 * `/listening/history`; its Radio tab is the radio home at `/radio` (international site only), so
 * switching to or from the Radio tab changes the address. `/listening` itself (the tab bar, the rail)
 * opens the tab the user was on last.
 */
import { FUN_LISTENING_BANDS, type FunListeningBand } from '@/types/fun-listening';

export const LISTENING_SEGMENT = 'listening';

export type ListeningPracticeTab = 'recommended' | 'all' | 'history';
export type ListeningTab = ListeningPracticeTab | 'radio';

/** The tabs in order: the international site has Radio third; the China site has no Radio (D72 (2)). */
export function listeningTabsFor(radioOffered: boolean): readonly ListeningTab[] {
  return radioOffered ? ['recommended', 'all', 'radio', 'history'] : ['recommended', 'all', 'history'];
}

const PRACTICE_TAB_SEGMENTS: Record<ListeningPracticeTab, string> = {
  recommended: 'for-you',
  all: 'all',
  history: 'history',
};

export function listeningHref(locale: string): string {
  return `/${locale}/${LISTENING_SEGMENT}`;
}

export function listeningTabHref(locale: string, tab: ListeningPracticeTab): string {
  return `${listeningHref(locale)}/${PRACTICE_TAB_SEGMENTS[tab]}`;
}

/** The practice tab a path segment names (`for-you`, `all`, `history`), or null. */
export function practiceTabOfSegment(segment: string | undefined): ListeningPracticeTab | null {
  const found = (Object.keys(PRACTICE_TAB_SEGMENTS) as ListeningPracticeTab[]).find(
    (tab) => PRACTICE_TAB_SEGMENTS[tab] === segment
  );
  return found ?? null;
}

export const LISTENING_TAB_STORAGE_KEY = 'kazi.listening.tab';
export const LISTENING_BAND_STORAGE_KEY = 'kazi.listening.band';

const isTab = (v: unknown): v is ListeningTab =>
  v === 'recommended' || v === 'all' || v === 'history' || v === 'radio';

/** The tab the user was on last; a value the app does not recognise counts as none. */
export function readListeningTab(): ListeningTab | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(LISTENING_TAB_STORAGE_KEY);
    return isTab(v) ? v : null;
  } catch {
    return null;
  }
}

export function writeListeningTab(tab: ListeningTab): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LISTENING_TAB_STORAGE_KEY, tab);
  } catch {
    /* storage unavailable: the tab is not remembered */
  }
}

/** The level the user picked with the level switch, or null (then `default_band` from `GET home`). */
export function readListeningBand(): FunListeningBand | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(LISTENING_BAND_STORAGE_KEY);
    return (FUN_LISTENING_BANDS as readonly string[]).includes(v ?? '') ? (v as FunListeningBand) : null;
  } catch {
    return null;
  }
}

export function writeListeningBand(band: FunListeningBand): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LISTENING_BAND_STORAGE_KEY, band);
  } catch {
    /* storage unavailable: the level is not remembered */
  }
}

/**
 * Who Easy Listening is open to by app language (easy-listening.md, Who sees it): Chinese or English.
 * Any other language shows `studio.comingSoon` and the app does not ask the server.
 */
export function isFunListeningLocale(locale: string | null | undefined): boolean {
  const tag = (locale ?? '').trim().toLowerCase().replace('_', '-');
  return tag === 'zh' || tag.startsWith('zh-') || tag === 'en' || tag.startsWith('en-');
}

/** The word list, opened from the word count on History; Back returns to History. */
export function listeningWordsHref(locale: string): string {
  return `${listeningHref(locale)}/words`;
}
