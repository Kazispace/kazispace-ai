/**
 * Top-level destinations: Exam · Listening · Scenes · Messages · Me, on every site (KAZI-1737;
 * kazispace-ui D72). The personal radio is Listening's Radio tab, on the international site only.
 * ❌ Former (KAZI-1485, D36): Exam · Radio · Scenes · Messages · Me; (KAZI-1733, D70) the China site
 * without Radio.
 *
 * (KAZI-1485, Owen 2026-11-26; kazispace-ui decisions D36, D38.) Exam opens the latest Space with the Space
 * list beside it (D38: its Chat mode is the spaces); Listening opens the tab the user was on last; Scenes and
 * Messages are their own pages;
 * Studio is no longer a destination: it is the first row of Me and keeps its address,
 * /clinic/hub, as a sub-screen of Me.
 *
 * ❌ Former (D27): Space · Studio · Me.
 *
 * Desktop draws them in the icon rail, mobile in the bottom tab bar; both read
 * the destination list and the active one from here so they cannot drift.
 */
import { buildClinicHubHref } from '@/lib/hub-entry';
import { getSurfacePath } from '@/lib/agent-transition/surfaces';
import { isSpacesEnabled } from '@/lib/spaces/constants';
import { RADIO_SEGMENT } from '@/lib/radio/routes';
import { SCENES_SEGMENT } from '@/lib/scenario/routes';
import { LISTENING_SEGMENT, listeningHref, practiceTabOfSegment } from '@/lib/fun-listening/routes';

export type TopLevelDestination = 'exam' | 'listening' | 'scenes' | 'messages' | 'me';

/**
 * The same five on every site (D72 (1)), so no site has six and the China site has no Radio item: its
 * radio is a tab inside Listening, international site only. ❌ Former (KAZI-1733, D70):
 * `topLevelDestinationsFor(radioOffered)`, four on the China site.
 */
export const TOP_LEVEL_DESTINATIONS: readonly TopLevelDestination[] = [
  'exam',
  'listening',
  'scenes',
  'messages',
  'me',
] as const;

export { SCENES_SEGMENT };
export const MESSAGES_SEGMENT = 'messages';

/**
 * KAZI-1733 (kazispace-ui D72 (4)): the blank screen that says only `studio.comingSoon`, with the tab bar and
 * no destination current. Old China-site radio addresses landed here until Listening shipped; since KAZI-1737
 * they open Listening (`middleware.ts`). The address stays, so a link someone kept still opens.
 */
export const COMING_SOON_SEGMENT = 'coming-soon';

export function comingSoonHref(locale: string): string {
  return `/${locale}/${COMING_SOON_SEGMENT}`;
}

export function topLevelHref(locale: string, destination: TopLevelDestination): string {
  switch (destination) {
    case 'exam':
      // Exam's Chat mode is the spaces (D38): the latest Space with the Space list beside it,
      // the old Space destination's resolver. With Spaces off, the main chat.
      // ❌ Former (D36): the English Space (`englishSpaceHref`).
      return isSpacesEnabled() ? `/${locale}/spaces` : getSurfacePath(locale, 'clinic');
    case 'listening':
      // The tab the user was on last (D72 (2)); Listening's screen decides.
      return listeningHref(locale);
    case 'scenes':
      return `/${locale}/${SCENES_SEGMENT}`;
    case 'messages':
      return `/${locale}/${MESSAGES_SEGMENT}`;
    case 'me':
      return `/${locale}/mine`;
  }
}

/** Studio, now a sub-screen of Me (D36): Me's first row opens it, its back link returns to Me. */
export function studioHref(locale: string): string {
  return buildClinicHubHref(locale);
}

/**
 * Plan & credits. Opened from Chat (an upgrade prompt or the paywall) it carries
 * `?return=chat`, so its back link returns to Chat instead of Me (kazispace-ui page
 * header spec, "Back target": back returns to the screen that opened this one).
 */
export function subscriptionHref(
  locale: string,
  opts: { fromChat?: boolean; fromRadio?: boolean; fromMessages?: boolean; fromListening?: boolean } = {}
): string {
  // From the Radio tab's plan line (kazispace-ui D37), back returns to the Radio tab.
  // From a system message about the subscription (KAZI-1603; Messages, Opening a row), back returns to Messages.
  // From a practice tab's plan line (KAZI-1737; easy-listening.md, Who sees it), back returns to Listening.
  const from = opts.fromChat
    ? '?return=chat'
    : opts.fromRadio
      ? '?return=radio'
      : opts.fromMessages
        ? '?return=messages'
        : opts.fromListening
          ? '?return=listening'
          : '';
  return `/${locale}/subscription${from}`;
}

/** Sub-screens of Me (profile edit, plan, credits). */
// `notifications`: the notification settings (KAZI-1603; Messages, Notification settings in Me).
// `memory`: My memory (KAZI-1792; my-memory.md): a Me sub-screen, so no tab bar and Me is current.
const ME_SUB_SCREENS = ['profile', 'credits', 'ledger', 'subscription', 'notifications', 'payments', 'orders', 'memory'];
/** Me and its sub-screens. */
const ME_SEGMENTS = ['mine', ...ME_SUB_SCREENS];

function pathSegments(pathname: string, locale: string): string[] {
  const rest = pathname.startsWith(`/${locale}`) ? pathname.slice(locale.length + 1) : pathname;
  return rest.split('/').filter(Boolean);
}

function isStudioPath(segments: string[]): boolean {
  return segments[0] === 'clinic' && segments[1] === 'hub';
}

/**
 * Which destination a path belongs to. Studio belongs to Me (D36). Everything in the
 * workspace that is not Radio, Scenes, Messages or Me is a conversation (the English
 * Space, the main chat, specialists, other spaces) and so is Exam.
 */
export function resolveTopLevelDestination(
  pathname: string,
  locale: string
): TopLevelDestination | null {
  const segments = pathSegments(pathname, locale);
  // The coming-soon screen belongs to no destination (D72 (4)): nothing is current.
  if (segments[0] === COMING_SOON_SEGMENT) return null;
  if (isStudioPath(segments)) return 'me';
  // The radio is Listening's Radio tab (D72 (3)): its home and its sub-screens belong to Listening.
  if (segments[0] === RADIO_SEGMENT || segments[0] === LISTENING_SEGMENT) return 'listening';
  if (segments[0] === SCENES_SEGMENT) return 'scenes';
  if (segments[0] === MESSAGES_SEGMENT) return 'messages';
  if (segments[0] && ME_SEGMENTS.includes(segments[0])) return 'me';
  return 'exam';
}

/** Screens reached from a top-level destination; they hide the mobile tab bar. */
// Derived from ME_SUB_SCREENS so a new Me sub-page cannot be added to only one list.
// ❌ Former: also `jobs` (KAZI-1564: the job pages are gone).
const SUB_SCREEN_SEGMENTS = [...ME_SUB_SCREENS];

/**
 * True on a top-level screen (Exam, Radio's home, Scenes, Messages, Me), where the mobile
 * tab bar shows. Studio and the radio's other screens (player, settings, replay) are
 * sub-screens (D36; ❌ former D28: every radio screen, the home included, was one).
 */
export function isTopLevelScreen(pathname: string, locale: string): boolean {
  const segments = pathSegments(pathname, locale);
  const first = segments[0];
  if (isStudioPath(segments)) return false;
  if (first === RADIO_SEGMENT) return segments.length === 1;
  // Listening (KAZI-1737; easy-listening.md, Screens and back): `/listening` and its three practice tabs are
  // the destination; a practice, a quote, a dictation and the word list are sub-screens.
  if (first === LISTENING_SEGMENT) return segments.length === 1 || (segments.length === 2 && practiceTabOfSegment(segments[1]) !== null);
  // Scenario English (KAZI-1502; scenario-english.md, Screens and back): the scene list is the destination;
  // the task card, the scene screen, the review and the practice records are sub-screens.
  if (first === SCENES_SEGMENT) return segments.length === 1;
  // Messages (KAZI-1603; messages.md, Layout): a screen opened from a tab (a message, later a feedback
  // conversation, a group, a post) is a sub-screen with back to Messages.
  if (first === MESSAGES_SEGMENT) return segments.length === 1;
  return !(first && SUB_SCREEN_SEGMENTS.includes(first));
}
