/** KAZI-1705 test data: one small case graph, shared by the mystery-case tests. Not used by the app. */
import type { RadioCase, RadioCaseLine, RadioCaseNode } from '@/lib/radio/case-api';

export const caseLine = (seq: number, over: Partial<RadioCaseLine> = {}): RadioCaseLine => ({
  seq,
  speaker: 'narrator',
  name: null,
  lang: 'en',
  text: `Line ${seq}.`,
  audio_url: `https://e/${seq}.mp3`,
  duration_ms: 2000,
  pause_ms: null,
  ...over,
});

const node = (node_id: string, type: RadioCaseNode['type'], lines: RadioCaseLine[], over: Partial<RadioCaseNode> = {}): RadioCaseNode => ({
  node_id,
  type,
  lines,
  next: null,
  choices: null,
  ending: null,
  ...over,
});

/**
 * n1 (scene) → n2 (choice: c1 → n3, c2 → n4) → n3 / n4 (scene) → n5 (accuse: a1 → r1, a2 → r2, a3 → r3)
 * → r1 solved / r2 wrong / r3 half.
 */
export const radioCase = (over: Partial<RadioCase> = {}): RadioCase => ({
  case_id: 'home_01',
  series_id: 'home',
  series_title: 'Small cases at home',
  episode: 1,
  title: 'The missing cake',
  levels: ['A1', 'A2', 'B1'],
  level: 'A2',
  script_checksum: 'sha256:abc',
  rate: 0.8,
  start: 'n1',
  nodes: [
    node('n1', 'scene', [caseLine(1), caseLine(2, { speaker: 'character', name: 'Mia' })], { next: 'n2' }),
    node('n2', 'choice', [caseLine(3)], {
      choices: [
        { choice_id: 'c1', label: 'Look in the kitchen', goto: 'n3' },
        { choice_id: 'c2', label: 'Ask the neighbour', goto: 'n4' },
      ],
    }),
    node('n3', 'scene', [caseLine(4)], { next: 'n5' }),
    node('n4', 'scene', [caseLine(5)], { next: 'n5' }),
    node('n5', 'accuse', [caseLine(6, { speaker: 'commentator', name: 'Host' })], {
      choices: [
        { choice_id: 'a1', label: 'The brother', goto: 'r1' },
        { choice_id: 'a2', label: 'The dog', goto: 'r2' },
        { choice_id: 'a3', label: 'The brother, by the window', goto: 'r3' },
      ],
    }),
    node('r1', 'reveal', [caseLine(7)], { ending: 'solved' }),
    node('r2', 'reveal', [caseLine(8)], { ending: 'wrong' }),
    node('r3', 'reveal', [caseLine(9)], { ending: 'half' }),
  ],
  resume: null,
  ...over,
});
