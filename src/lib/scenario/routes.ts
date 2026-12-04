/**
 * Scenario English lives under `/scenes` (KAZI-1502; kazispace-ui scenario-english.md, Screens and back).
 * The scene list is the Scenes destination, with the tab bar; the task card, the scene screen, the review
 * and the practice records are sub-screens without it (`lib/top-level-nav.ts`, `isTopLevelScreen`).
 */
export const SCENES_SEGMENT = 'scenes';

export function scenesHref(locale: string): string {
  return `/${locale}/${SCENES_SEGMENT}`;
}

/** A scene's task card. */
export function sceneCardHref(locale: string, cardKey: string): string {
  return `${scenesHref(locale)}/card/${encodeURIComponent(cardKey)}`;
}

/** The scene screen. Opened only by Start on a task card; there is no deep link to a scene. */
export function scenePlayHref(locale: string): string {
  return `${scenesHref(locale)}/play`;
}

/**
 * Who is offered Scenario English (scenario-english.md, Who sees it): a Chinese interface only. The server
 * decides too (`403 scenario_refused`); this only stops the app from asking for a closed language.
 */
export function isScenarioLocale(locale: string | null | undefined): boolean {
  const tag = (locale ?? '').trim().toLowerCase().replace('_', '-');
  return tag === 'zh' || tag.startsWith('zh-');
}

/** A scene's review (scenario-english.md, Review). Reached when a scene ends, and from the practice records. */
export function sceneReviewHref(locale: string, sessionId: string, cardKey?: string | null): string {
  // From the practice records the card's key rides along, for "Practise this scene again": the review's own
  // answer does not carry it.
  const card = cardKey ? `?card=${encodeURIComponent(cardKey)}` : '';
  return `${scenesHref(locale)}/review/${encodeURIComponent(sessionId)}${card}`;
}

/** The practice records (scenario-english.md, Practice records). */
export function sceneRecordsHref(locale: string): string {
  return `${scenesHref(locale)}/records`;
}

/** Making a scene (scenario-english.md 0.11, Custom scenes). */
export function sceneCustomHref(locale: string): string {
  return `${scenesHref(locale)}/custom`;
}
