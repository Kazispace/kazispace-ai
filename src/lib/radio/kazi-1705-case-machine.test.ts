/**
 * KAZI-1705 — mystery cases: where the listener is in a case graph (`case-machine`), and what the two case
 * routes are sent (`case-api`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiRequest: m.apiRequest }));

import { getRadioCase, putRadioCaseProgress } from '@/lib/radio/case-api';
import { canResumeCase, chooseCase, linesDone, resumeCase, startCase, type CaseState } from '@/lib/radio/case-machine';
import { caseLine, radioCase } from '@/lib/radio/kazi-1705-case-fixture';
import { radioCaseHref } from '@/lib/radio/routes';

const C = radioCase();

describe('the case machine', () => {
  it('starts at the first node, speaking its lines, with the path holding only that node', () => {
    expect(startCase(C)).toEqual({ nodeId: 'n1', path: ['n1'], phase: 'lines', ending: null, entry: 1 });
  });

  it('a scene goes on to its next node by itself once its lines are heard', () => {
    const s = linesDone(C, startCase(C));
    expect(s).toMatchObject({ nodeId: 'n2', path: ['n1', 'n2'], phase: 'lines', entry: 2 });
  });

  it('a choice waits for a pick after its lines, and not before', () => {
    const atChoice = linesDone(C, startCase(C));
    // Picking while the lines are still being spoken does nothing.
    expect(chooseCase(C, atChoice, 'c1')).toBe(atChoice);
    const waiting = linesDone(C, atChoice);
    expect(waiting).toMatchObject({ nodeId: 'n2', phase: 'choosing', entry: 2 });
    // The lines ending again (the listener replayed them) changes nothing.
    expect(linesDone(C, waiting)).toBe(waiting);
    // Neither does a choice this node does not have.
    expect(chooseCase(C, waiting, 'a1')).toBe(waiting);
    expect(chooseCase(C, waiting, 'c2')).toMatchObject({ nodeId: 'n4', path: ['n1', 'n2', 'n4'], phase: 'lines', entry: 3 });
  });

  it.each([
    ['a1', 'r1', 'solved'],
    ['a2', 'r2', 'wrong'],
    ['a3', 'r3', 'half'],
  ] as const)('accusing %s leads to reveal %s, which ends the case as %s after its lines', (choice, reveal, ending) => {
    let s = startCase(C);
    s = linesDone(C, s); // n2
    s = chooseCase(C, linesDone(C, s), 'c1'); // n3
    s = linesDone(C, s); // n5
    expect(s).toMatchObject({ nodeId: 'n5', phase: 'lines' });
    s = chooseCase(C, linesDone(C, s), choice);
    expect(s).toMatchObject({ nodeId: reveal, path: ['n1', 'n2', 'n3', 'n5', reveal], phase: 'lines', ending: null });
    s = linesDone(C, s);
    expect(s).toMatchObject({ nodeId: reveal, phase: 'ended', ending });
    // Over: nothing moves it.
    expect(linesDone(C, s)).toBe(s);
    expect(chooseCase(C, s, 'a1')).toBe(s);
  });

  it('starting over is a new entry of the first node', () => {
    const ended: CaseState = { nodeId: 'r1', path: ['n1', 'r1'], phase: 'ended', ending: 'solved', entry: 7 };
    expect(startCase(C, ended)).toEqual({ nodeId: 'n1', path: ['n1'], phase: 'lines', ending: null, entry: 8 });
  });

  it('continues from the first line of the stored node with the stored path', () => {
    expect(resumeCase(C, { node_id: 'n5', path: ['n1', 'n2', 'n4', 'n5'] })).toEqual({
      nodeId: 'n5',
      path: ['n1', 'n2', 'n4', 'n5'],
      phase: 'lines',
      ending: null,
      entry: 1,
    });
    // A stored path that stops before the node gets the node added.
    expect(resumeCase(C, { node_id: 'n3', path: ['n1', 'n2'] }).path).toEqual(['n1', 'n2', 'n3']);
  });

  it('a stored place this graph does not have cannot be continued: from the top instead', () => {
    expect(canResumeCase(C, null)).toBe(false);
    expect(canResumeCase(C, { node_id: 'gone', path: ['n1', 'gone'] })).toBe(false);
    expect(canResumeCase(C, { node_id: 'n2', path: ['gone', 'n2'] })).toBe(false);
    expect(canResumeCase(C, { node_id: 'n2', path: ['n1', 'n2'] })).toBe(true);
    expect(resumeCase(C, { node_id: 'gone', path: ['gone'] })).toMatchObject({ nodeId: 'n1', path: ['n1'] });
  });

  it('a node with no lines has nothing to wait for', () => {
    const quiet = radioCase({
      nodes: C.nodes.map((n) => (n.node_id === 'n1' || n.node_id === 'n2' ? { ...n, lines: [] } : n)),
    });
    // n1 (no lines) → n2 (a choice with no lines): the cards are due at once.
    expect(startCase(quiet)).toMatchObject({ nodeId: 'n2', path: ['n1', 'n2'], phase: 'choosing' });
  });

  it('a broken script ends instead of hanging: a missing next, no choices, scenes that loop without lines', () => {
    const noNext = radioCase({ nodes: [{ ...C.nodes[0], next: 'gone' }] });
    expect(linesDone(noNext, startCase(noNext))).toMatchObject({ phase: 'ended', ending: null });
    const noChoices = radioCase({ start: 'n2', nodes: [{ ...C.nodes[1], choices: [] }] });
    expect(linesDone(noChoices, startCase(noChoices))).toMatchObject({ phase: 'ended', ending: null });
    const loop = radioCase({
      nodes: [
        { ...C.nodes[0], next: 'x' },
        { node_id: 'x', type: 'scene', lines: [], next: 'y', choices: null, ending: null },
        { node_id: 'y', type: 'scene', lines: [], next: 'x', choices: null, ending: null },
      ],
    });
    expect(linesDone(loop, startCase(loop))).toMatchObject({ phase: 'ended', ending: null });
    // A loop through a node that does have lines is the script's business: it plays again.
    const spoken = radioCase({ nodes: [{ ...C.nodes[0], lines: [caseLine(1)], next: 'n1' }] });
    expect(linesDone(spoken, startCase(spoken))).toMatchObject({ nodeId: 'n1', path: ['n1', 'n1'], phase: 'lines', entry: 2 });
  });
});

describe('the case routes', () => {
  beforeEach(() => {
    m.apiRequest.mockReset();
    m.apiRequest.mockResolvedValue({ success: true, data: {} });
  });

  it('GET a case: no query without a level, ?level= with one', async () => {
    await getRadioCase('home 01');
    expect(m.apiRequest.mock.calls.at(-1)?.[0]).toBe('/api/v1/radio/cases/home%2001');
    await getRadioCase('home_01', 'A1');
    expect(m.apiRequest.mock.calls.at(-1)?.[0]).toBe('/api/v1/radio/cases/home_01?level=A1');
  });

  it('PUT progress: exactly the five fields, with keepalive', async () => {
    await putRadioCaseProgress('home_01', {
      level: 'A2',
      scriptChecksum: 'sha256:abc',
      nodeId: 'n2',
      path: ['n1', 'n2'],
      at: new Date('2026-12-18T08:00:00.000Z'),
    });
    const [url, init] = m.apiRequest.mock.calls.at(-1)!;
    expect(url).toBe('/api/v1/radio/cases/home_01/progress');
    expect(init).toMatchObject({ method: 'PUT', keepalive: true });
    expect(JSON.parse(init.body as string)).toEqual({
      level: 'A2',
      script_checksum: 'sha256:abc',
      node_id: 'n2',
      path: ['n1', 'n2'],
      at: '2026-12-18T08:00:00.000Z',
    });
  });

  it('the link to a case', () => {
    expect(radioCaseHref('zh', 'home_01')).toBe('/zh/radio/case/home_01');
  });
});
