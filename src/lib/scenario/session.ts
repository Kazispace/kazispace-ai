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

/**
 * The scene Start opened, without handing it over yet (KAZI-1537). A render may run twice (React's development
 * StrictMode calls a state initializer twice), so reading must not consume; `releaseStartedScene` does, after mount.
 */
export function peekStartedScene(): StartedScene | null {
  return started;
}

/** Hands `s` over for good: a later scene screen (or a reload) does not get it again. A newer scene is kept. */
export function releaseStartedScene(s: StartedScene): void {
  if (started === s) started = null;
}

/** The scene Start opened, once: a second scene screen (or a reload) does not get it again. */
export function takeStartedScene(): StartedScene | null {
  const s = started;
  started = null;
  return s;
}

/**
 * What a finished scene hands to its review: the card's entry in `last_results` from before the scene, for
 * "Compared with last time", and the card's key, for "Practise this scene again". In memory only: a review
 * opened later (from the practice records, or after a reload) has neither and leaves the comparison out.
 */
export interface FinishedScene {
  sessionId: string;
  cardKey: string;
  lastResult: ScenarioLastResult | null;
}

let finished: FinishedScene | null = null;

export function setFinishedScene(f: FinishedScene): void {
  finished = f;
}

export function finishedSceneFor(sessionId: string): FinishedScene | null {
  return finished && finished.sessionId === sessionId ? finished : null;
}

const MIC_CONSENT_KEY = 'kazi.scenes.micConsent';

/** The "explain first" card was answered with Allow on this device (scenario-english.md, Recording). */
export function sceneMicConsented(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(MIC_CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSceneMicConsented(): void {
  try {
    window.localStorage.setItem(MIC_CONSENT_KEY, '1');
  } catch {
    // Storage blocked (a private window): the card shows again next visit, which is safe.
  }
}
