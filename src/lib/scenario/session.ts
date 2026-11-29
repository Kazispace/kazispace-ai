/**
 * Scenario English (KAZI-1502): hands the scene that Start opened to the scene screen.
 *
 * Held in memory only: there is no saved place and no "continue later" (scenario-english.md, Screens and
 * back). A scene screen opened with nothing here (a reload, a link) goes back to the scene list, whose
 * `open_session_id` then ends the scene that was left.
 */
import type { ScenarioLastResult, ScenarioSession } from '@/types/scenario';

export interface StartedScene {
  session: ScenarioSession;
  /**
   * This card's entry in `last_results` before the scene started, if any: the review compares against it
   * (scenario-english.md, Review: "Compared with last time").
   */
  lastResult: ScenarioLastResult | null;
}

let started: StartedScene | null = null;

export function setStartedScene(s: StartedScene): void {
  started = s;
}

/** The scene Start opened, once: a second scene screen (or a reload) does not get it again. */
export function takeStartedScene(): StartedScene | null {
  const s = started;
  started = null;
  return s;
}
