/**
 * KAZI-1695 (Exam 0.17.2, D67): in Past sets the correct count is green when correct ≥ min(3, total), else red;
 * band scores (writing / speaking) are not coloured. JIRA KAZI-1695 comment 18204 confirms the min(3, total) rule.
 */
import { describe, expect, it } from 'vitest';
import { scoreTone } from './model';

const score = (correct: number, total: number) => ({ kind: 'score' as const, correct, total });

describe('scoreTone (Past sets colour)', () => {
  it.each([
    [3, 5, 'good'],
    [5, 5, 'good'],
    [2, 5, 'low'],
    [0, 5, 'low'],
    [2, 2, 'good'],
    [1, 2, 'low'],
    [1, 1, 'good'],
    [0, 1, 'low'],
  ])('%i / %i is %s', (correct, total, tone) => {
    expect(scoreTone(score(correct, total))).toBe(tone);
  });

  it('does not colour band scores or a missing result', () => {
    expect(scoreTone({ kind: 'band', score: 6.5, max: 9 })).toBeNull();
    expect(scoreTone(null)).toBeNull();
    expect(scoreTone(undefined)).toBeNull();
  });
});
