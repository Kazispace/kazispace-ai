'use client';

import type { CSSProperties } from 'react';

/** The states of the scene screen's status line (kazispace-ui scenario-english.md, The status line). */
export type SceneStatus =
  | 'roleSpeaking'
  | 'roleSpeakingAuto'
  | 'recording'
  | 'listening'
  | 'hearing'
  | 'checking'
  | 'stillListening'
  | 'thinking';

/** The microphone level (RMS, speech is about 0.04 to 0.3) as 0..1 for the orb. */
export function orbLevel(status: SceneStatus, level: number): number {
  if (status !== 'hearing' && status !== 'recording' && status !== 'listening' && status !== 'stillListening') return 0;
  if (!Number.isFinite(level) || level <= 0) return 0;
  return Math.min(1, Math.round((level / 0.22) * 100) / 100);
}

/**
 * KAZI-1845: one orb that shows what the scene is doing; it sits beside the microphone. Decoration
 * (`aria-hidden`): the words of `SceneStatusLine` are the live region. Its look is in `globals.css` (`.voice-orb`).
 */
export function SceneVoiceOrb({ status, level }: { status: SceneStatus; level: number }) {
  return (
    <div
      aria-hidden
      className="voice-orb justify-self-start"
      data-testid="scene-voice-orb"
      data-state={status}
      style={{ '--lvl': orbLevel(status, level) } as CSSProperties}
    >
      <span className="voice-orb__halo" />
      <span className="voice-orb__core" />
      <span className="voice-orb__sheen" />
      <span className="voice-orb__bars">
        <span />
        <span />
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}

/** The same thing in words, above the microphone. */
export function SceneStatusLine({ status, text }: { status: SceneStatus; text: string }) {
  return (
    <p data-testid="scene-status" data-status={status} role="status" className="min-h-5 text-sm font-medium text-radio-secondary">
      {text}
    </p>
  );
}
