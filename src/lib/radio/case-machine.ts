/**
 * Where a listener is in a mystery case (KAZI-1705). Pure: no audio, no network, no clock.
 *
 * A case is a graph of nodes. The player speaks a node's lines, then:
 * - `scene`: goes on to `next` by itself;
 * - `choice` / `accuse`: waits until the listener picks one of `choices`, then goes to its `goto`;
 * - `reveal`: the case is over, with the node's `ending`.
 *
 * The player calls `linesDone` when the current node's lines have been heard and `chooseCase` when the listener
 * picks. `path` is every node entered so far, the current one last (what the progress write sends).
 */
import type { RadioCaseEnding, RadioCaseNode, RadioCaseResume } from '@/lib/radio/case-api';

export type CasePhase = 'lines' | 'choosing' | 'ended';

export interface CaseGraph {
  start: string;
  nodes: RadioCaseNode[];
}

export interface CaseState {
  nodeId: string;
  path: string[];
  phase: CasePhase;
  /** Set in `ended`; `null` there when the graph ran out without a reveal (a broken script). */
  ending: RadioCaseEnding | null;
  /** Goes up by one each time a node is entered, the same node again included. */
  entry: number;
}

export function caseNode(graph: CaseGraph, nodeId: string | null | undefined): RadioCaseNode | null {
  if (!nodeId) return null;
  return graph.nodes.find((n) => n.node_id === nodeId) ?? null;
}

/** What follows a node's lines, without moving: used by `linesDone` and for a node that has no lines. */
function afterLines(graph: CaseGraph, state: CaseState): CaseState {
  let s = state;
  // A node with no lines has nothing to wait for; the bound stops a script that loops through such nodes.
  for (let hops = 0; hops <= graph.nodes.length; hops += 1) {
    const node = caseNode(graph, s.nodeId);
    if (!node) return { ...s, phase: 'ended', ending: null };
    if (node.type === 'reveal') return { ...s, phase: 'ended', ending: node.ending ?? null };
    if (node.type === 'choice' || node.type === 'accuse') {
      return node.choices?.length ? { ...s, phase: 'choosing' } : { ...s, phase: 'ended', ending: null };
    }
    const next = caseNode(graph, node.next);
    if (!next) return { ...s, phase: 'ended', ending: null };
    s = { nodeId: next.node_id, path: [...s.path, next.node_id], phase: 'lines', ending: null, entry: s.entry + 1 };
    if (next.lines.length > 0) return s;
  }
  return { ...s, phase: 'ended', ending: null };
}

function enter(graph: CaseGraph, nodeId: string, path: string[], entry: number): CaseState {
  const s: CaseState = { nodeId, path, phase: 'lines', ending: null, entry };
  const node = caseNode(graph, nodeId);
  return node && node.lines.length > 0 ? s : afterLines(graph, s);
}

/** From the top. `entry` continues from `after` so that starting over is a new entry of the first node. */
export function startCase(graph: CaseGraph, after?: CaseState | null): CaseState {
  return enter(graph, graph.start, [graph.start], (after?.entry ?? 0) + 1);
}

/** Whether a stored place can be continued from: its node, and every node on its path, is in this graph. */
export function canResumeCase(graph: CaseGraph, resume: RadioCaseResume | null | undefined): resume is RadioCaseResume {
  if (!resume || !caseNode(graph, resume.node_id)) return false;
  return (resume.path ?? []).every((id) => !!caseNode(graph, id));
}

/** From the first line of the stored node, with the stored path. A place that cannot be used ⇒ from the top. */
export function resumeCase(graph: CaseGraph, resume: RadioCaseResume): CaseState {
  if (!canResumeCase(graph, resume)) return startCase(graph);
  const stored = resume.path ?? [];
  const path = stored[stored.length - 1] === resume.node_id ? [...stored] : [...stored, resume.node_id];
  return enter(graph, resume.node_id, path, 1);
}

/** The current node's lines have been heard. Does nothing unless the lines were what was being waited for. */
export function linesDone(graph: CaseGraph, state: CaseState): CaseState {
  return state.phase === 'lines' ? afterLines(graph, state) : state;
}

/** The listener picked. Does nothing unless a pick is awaited and `choiceId` is one of this node's choices. */
export function chooseCase(graph: CaseGraph, state: CaseState, choiceId: string): CaseState {
  if (state.phase !== 'choosing') return state;
  const choice = caseNode(graph, state.nodeId)?.choices?.find((c) => c.choice_id === choiceId);
  const target = caseNode(graph, choice?.goto);
  if (!choice || !target) return state;
  return enter(graph, target.node_id, [...state.path, target.node_id], state.entry + 1);
}
