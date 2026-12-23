/**
 * How Easy Listening shows its data (KAZI-1737; kazispace-ui easy-listening.md, "For you", "All", "Look").
 */
import { itemPath } from '@/lib/fun-listening/api';
import { listeningHref, type ListeningPracticeTab } from '@/lib/fun-listening/routes';
import type { FunListeningAttribution, FunListeningKind } from '@/types/fun-listening';

/** The copy key under `listening.kind` for each kind. */
export const LISTENING_KIND_KEY: Record<FunListeningKind, 'scene' | 'explainer' | 'dictation' | 'quote'> = {
  scene_dialogue: 'scene',
  life_explainer: 'explainer',
  dictation: 'dictation',
  daily_quote: 'quote',
};

/** A practice's title in the app's language: Chinese on a Chinese interface, English otherwise; the other one when it is missing. */
export function itemTitle(
  item: { title_zh?: string | null; title_en?: string | null },
  locale: string
): string {
  const zh = item.title_zh?.trim() || '';
  const en = item.title_en?.trim() || '';
  return locale === 'zh' ? zh || en : en || zh;
}

/** The length, in whole minutes (at least 1), in the app language's unit format. */
export function lengthLabel(durationMs: number, locale: string): string {
  const minutes = Math.max(1, Math.round(durationMs / 60_000));
  try {
    return new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'short' }).format(minutes);
  } catch {
    return `${minutes} min`;
  }
}

/** A `YYYY-MM-DD` date as given, in the app language's date format; the app never decides "today". */
export function releaseDateLabel(releaseDate: string, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(releaseDate);
  if (!m) return releaseDate;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  try {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return releaseDate;
  }
}

/** The source line of a quote, without the "Adapted from" lead-in (the card adds that). */
export function attributionText(attribution: FunListeningAttribution): string {
  return [attribution.author, attribution.work, attribution.locator]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ');
}

export function isAdapted(attribution: FunListeningAttribution): boolean {
  return attribution.form === 'adapted';
}

/**
 * A practice, dictation or quote page. `from` is the tab Back returns to (Screens and back). `band`, when
 * given, is the level the card showed, so the page opens at it (All: the list's level is not the user's).
 */
export function listeningItemHref(locale: string, itemId: string, from: ListeningPracticeTab, band?: string | null): string {
  const level = band ? `&band=${encodeURIComponent(band)}` : '';
  return `${listeningHref(locale)}/item/${itemPath(itemId)}?from=${from}${level}`;
}
