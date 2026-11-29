/**
 * @vitest-environment jsdom
 *
 * KAZI-1530 (kazispace-test ET-93, cn-chengdu 2026-11-29): a Gaokao cloze was
 * submitted from the passage dialog, the server graded it (「答对 4 / 15」 in the
 * session history 6 s later), but the page showed neither the learner's answer
 * line nor the grade, and the passage card stayed the last, active message.
 *
 * Mechanism: after a send whose response carries no server assistant id,
 * `sendMessage` re-reads the history. The history-sync effect in `useSpaceTurn`
 * re-runs on every `isFetching` / `isError` flip of the shared history query and
 * re-applied the *cached* window — a snapshot from before this turn — through
 * `applySpaceHistoryWindowRows`, which keeps only incoming rows. The new user
 * row and the reply exist only locally until a fresh read lands, so they were
 * dropped. These tests pin that the turn survives a failed re-read and a stale one.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSpaceStore } from '@/lib/store';
import type { SpaceChatMessage } from '@/lib/spaces/turn';

const SPACE = 'sp_k1530';
const SESSION = 'sess_sp_k1530';
const REPLY = '答对 4 / 15。';
const ANSWERS = '(1) A) invites (2) A) cook';

/** The history the page had before the submit: the opener and the passage card. */
const BEFORE: SpaceChatMessage[] = [
  { id: '201', role: 'user', content: '练完形' },
  { id: '202', role: 'assistant', content: '这是一篇高考英语完形填空，共 15 个空。' },
];

const queryState = vi.hoisted(() => ({
  data: undefined as SpaceChatMessage[] | undefined,
  isSuccess: true,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
}));

const fetchHistory = vi.hoisted(() => vi.fn<() => Promise<SpaceChatMessage[]>>());
const sendSpaceTurn = vi.hoisted(() => vi.fn());

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/lib/spaces/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spaces/constants')>();
  return { ...actual, isSpacesEnabled: () => true };
});

vi.mock('@/lib/spaces-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/spaces-api')>();
  return { ...actual, sendSpaceTurn: (...args: unknown[]) => sendSpaceTurn(...args) };
});

vi.mock('@/hooks/use-space-history', () => ({
  useSpaceHistoryQuery: () => queryState,
  useFetchSpaceHistory: () => fetchHistory,
  useHydrateSpaceHistory: () => async () => [],
}));

import { useSpaceTurn } from '@/hooks/use-space-turn';

let send: ((text: string) => Promise<unknown>) | null = null;

function Probe() {
  const { messages, sendMessage } = useSpaceTurn(SPACE, SESSION, 'zh');
  send = sendMessage;
  return (
    <ul>
      {messages.map((m) => (
        <li key={m.id} data-role={m.role}>
          {m.content}
        </li>
      ))}
    </ul>
  );
}

describe('KAZI-1530 a sent turn survives the history sync', () => {
  let container: HTMLDivElement;
  let root: Root;

  const texts = () => Array.from(container.querySelectorAll('li')).map((li) => li.textContent);
  const render = async () => {
    await act(async () => {
      root.render(<Probe />);
    });
  };

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    useSpaceStore.getState().clearSpaceSlice(SPACE);
    queryState.data = BEFORE;
    queryState.isSuccess = true;
    queryState.isError = false;
    queryState.isFetching = false;
    fetchHistory.mockReset();
    sendSpaceTurn.mockReset();
    // The graded turn: a reply, but no server assistant id ⇒ the hook re-reads history.
    sendSpaceTurn.mockResolvedValue({ success: true, data: { reply_text: REPLY } });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await render();
    expect(texts()).toEqual(BEFORE.map((m) => m.content));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    send = null;
  });

  it('keeps the answer and the grade when the history re-read fails', async () => {
    fetchHistory.mockRejectedValue(new Error('net::ERR_TUNNEL_CONNECTION_FAILED'));
    await act(async () => {
      await send!(ANSWERS);
    });
    expect(texts()).toEqual([...BEFORE.map((m) => m.content), ANSWERS, REPLY]);

    // The shared query reports the failed read; the sync effect re-runs with the cached window.
    queryState.isError = true;
    await render();
    queryState.isError = false;
    queryState.isFetching = true;
    await render();
    queryState.isFetching = false;
    await render();

    expect(texts()).toEqual([...BEFORE.map((m) => m.content), ANSWERS, REPLY]);
  });

  it('keeps the answer and the grade when the re-read returns a window from before the turn', async () => {
    fetchHistory.mockImplementation(async () => {
      // fetchQuery writes the same (stale) window into the shared query.
      queryState.data = [...BEFORE];
      return queryState.data;
    });
    await act(async () => {
      await send!(ANSWERS);
    });
    await render();

    expect(texts()).toEqual([...BEFORE.map((m) => m.content), ANSWERS, REPLY]);
  });

  it('shows the answer once and keeps the grade when the re-read is half saved', async () => {
    // #328 review 🟡: the backend saves the learner's row before the reply (ET-93: 5.5 s apart).
    const half: SpaceChatMessage[] = [...BEFORE, { id: '203', role: 'user', content: ANSWERS }];
    fetchHistory.mockImplementation(async () => {
      queryState.data = half;
      return half;
    });
    await act(async () => {
      await send!(ANSWERS);
    });
    queryState.isFetching = true;
    await render();
    queryState.isFetching = false;
    await render();

    expect(texts()).toEqual([...BEFORE.map((m) => m.content), ANSWERS, REPLY]);
    const ids = useSpaceStore.getState().getSpaceSlice(SPACE).messages.map((m) => m.id);
    expect(ids.slice(0, 3)).toEqual(['201', '202', '203']);
  });

  it('still takes the server rows when the re-read has the turn', async () => {
    const after: SpaceChatMessage[] = [
      ...BEFORE,
      { id: '203', role: 'user', content: ANSWERS },
      { id: '204', role: 'assistant', content: REPLY },
    ];
    fetchHistory.mockImplementation(async () => {
      queryState.data = after;
      return after;
    });
    await act(async () => {
      await send!(ANSWERS);
    });
    await render();

    expect(texts()).toEqual(after.map((m) => m.content));
    const ids = useSpaceStore.getState().getSpaceSlice(SPACE).messages.map((m) => m.id);
    expect(ids).toEqual(['201', '202', '203', '204']);
  });
});

describe('KAZI-1530 keepUnsyncedSpaceTail', () => {
  const card: SpaceChatMessage = { id: '202', role: 'assistant', content: 'card' };
  const opener: SpaceChatMessage = { id: '201', role: 'user', content: '练完形' };
  const answer: SpaceChatMessage = { id: 'user_1732900000000', role: 'user', content: ANSWERS, status: 'sent' };
  const reply: SpaceChatMessage = { id: 'assistant_1732900006000', role: 'assistant', content: REPLY };

  it('keeps local rows after the last row a lagging window knows', async () => {
    const { keepUnsyncedSpaceTail } = await import('@/lib/spaces/space-history-query');
    const previous = [opener, card, answer, reply];
    expect(keepUnsyncedSpaceTail(previous, [opener, card], [opener, card])).toBe(previous);
  });

  it('leaves the turn to the server once the window has anything newer', async () => {
    const { keepUnsyncedSpaceTail } = await import('@/lib/spaces/space-history-query');
    const server = [opener, card, { id: '203', role: 'user' as const, content: ANSWERS }, { id: '204', role: 'assistant' as const, content: REPLY }];
    expect(keepUnsyncedSpaceTail([opener, card, answer, reply], server, server)).toBe(server);
  });

  it('keeps only rows the page added itself, in their order, without duplicates', async () => {
    const { keepUnsyncedSpaceTail } = await import('@/lib/spaces/space-history-query');
    const stray: SpaceChatMessage = { id: 'msg_assistant_abc', role: 'assistant', content: 'x' };
    const next = [opener, card, reply];
    expect(
      keepUnsyncedSpaceTail([opener, card, stray, answer, reply], [opener, card], next).map((m) => m.id)
    ).toEqual(['201', '202', answer.id, reply.id]);
  });

  it('changes nothing when the window does not reach the local rows', async () => {
    const { keepUnsyncedSpaceTail } = await import('@/lib/spaces/space-history-query');
    const next = [{ id: '901', role: 'user' as const, content: 'other' }];
    expect(keepUnsyncedSpaceTail([opener, card, answer], next, next)).toBe(next);
    expect(keepUnsyncedSpaceTail([], [opener], [opener])).toEqual([opener]);
  });
});

describe('KAZI-1530 a window that has the answer but not yet the grade (#328 review 🟡)', () => {
  const opener: SpaceChatMessage = { id: '201', role: 'user', content: '练完形' };
  const card: SpaceChatMessage = { id: '202', role: 'assistant', content: 'card' };
  const answer: SpaceChatMessage = { id: 'user_100', role: 'user', content: ANSWERS, status: 'sent' };
  const reply: SpaceChatMessage = { id: 'assistant_101', role: 'assistant', content: REPLY };
  const serverAnswer: SpaceChatMessage = { id: '203', role: 'user', content: ANSWERS };
  const serverReply: SpaceChatMessage = { id: '204', role: 'assistant', content: REPLY };

  it('keeps the local reply until the server has it, without a second answer row', async () => {
    const { applySpaceHistoryWindowRows, keepUnsyncedSpaceTail } = await import(
      '@/lib/spaces/space-history-query'
    );
    const previous = [opener, card, answer, reply];
    const half = [opener, card, serverAnswer];
    const got = keepUnsyncedSpaceTail(previous, half, applySpaceHistoryWindowRows(previous, half));
    expect(got.map((m) => m.id)).toEqual(['201', '202', '203', 'assistant_101']);

    const full = [...half, serverReply];
    const after = keepUnsyncedSpaceTail(got, full, applySpaceHistoryWindowRows(got, full));
    expect(after.map((m) => m.id)).toEqual(['201', '202', '203', '204']);
  });

  it('re-applying the half-saved window to the merged list changes nothing', async () => {
    const { applySpaceHistoryWindowRows, keepUnsyncedSpaceTail } = await import(
      '@/lib/spaces/space-history-query'
    );
    const merged = [opener, card, serverAnswer, reply];
    const half = [opener, card, serverAnswer];
    const again = keepUnsyncedSpaceTail(merged, half, applySpaceHistoryWindowRows(merged, half));
    expect(again).toBe(merged);
  });
});

describe('KAZI-1530 pairing by turn (#328 re-review)', () => {
  const opener: SpaceChatMessage = { id: '1', role: 'user', content: 'opener' };

  it('a failed row is never used up by the next turn, and the next turn is not shown twice', async () => {
    const { applySpaceHistoryWindowRows, keepUnsyncedSpaceTail } = await import(
      '@/lib/spaces/space-history-query'
    );
    const failed: SpaceChatMessage = { id: 'user_50', role: 'user', content: 'lost?', status: 'failed' };
    const previous: SpaceChatMessage[] = [
      opener,
      failed,
      { id: 'user_100', role: 'user', content: 'B', status: 'sent' },
      { id: 'assistant_101', role: 'assistant', content: 'reply B' },
    ];
    const window: SpaceChatMessage[] = [
      opener,
      { id: '203', role: 'user', content: 'B' },
      { id: '204', role: 'assistant', content: 'reply B' },
    ];
    const got = keepUnsyncedSpaceTail(previous, window, applySpaceHistoryWindowRows(previous, window));
    expect(got.map((m) => m.id)).toEqual(['1', '203', '204', 'user_50']);
    expect(got.filter((m) => m.content === 'B')).toHaveLength(1);
  });

  it('a server turn with two assistant rows does not use up the next turn’s local reply', async () => {
    const { applySpaceHistoryWindowRows, keepUnsyncedSpaceTail } = await import(
      '@/lib/spaces/space-history-query'
    );
    const previous: SpaceChatMessage[] = [
      opener,
      { id: 'user_100', role: 'user', content: 'A', status: 'sent' },
      { id: 'assistant_101', role: 'assistant', content: 'reply A' },
      { id: 'user_102', role: 'user', content: 'B', status: 'sent' },
      { id: 'assistant_103', role: 'assistant', content: 'reply B' },
    ];
    const window: SpaceChatMessage[] = [
      opener,
      { id: '203', role: 'user', content: 'A' },
      { id: '204', role: 'assistant', content: 'reply A' },
      { id: '205', role: 'assistant', content: 'card for A' },
    ];
    const got = keepUnsyncedSpaceTail(previous, window, applySpaceHistoryWindowRows(previous, window));
    expect(got.map((m) => m.id)).toEqual(['1', '203', '204', '205', 'user_102', 'assistant_103']);
  });
});
