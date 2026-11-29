import { fetchChatHistory } from '@/lib/api-client';
import {
  applyHistoryWindowRows,
  capHistoryHydrateIds,
  mergeHydratedHistoryRows,
  parseChatHistoryResponse,
  windowedHistoryQuery,
} from '@/lib/chat/history-window';
import {
  SPACE_HISTORY_GC_MS,
  SPACE_HISTORY_STALE_MS,
} from '@/lib/spaces/perf-policy';
import {
  mapSpaceHistoryMessages,
  type SpaceChatMessage,
} from '@/lib/spaces/turn';

/** Shared TanStack Query key for master-session history (KAZI-562). */
export const spaceHistoryQueryKey = (
  masterSessionId: string,
  locale: string
) => ['space-history', masterSessionId, locale] as const;

export const SPACE_HISTORY_QUERY_DEFAULTS = {
  staleTime: SPACE_HISTORY_STALE_MS,
  gcTime: SPACE_HISTORY_GC_MS,
  /** Warm A→B→A must not refetch on remount (KAZI-566). Send path uses fetchQuery. */
  refetchOnMount: false,
  refetchOnWindowFocus: false,
} as const;

/**
 * QueryFn for Space chat history. Honors TanStack Query AbortSignal.
 */
export async function fetchSpaceHistoryMessages(
  masterSessionId: string,
  locale: string,
  signal?: AbortSignal
): Promise<SpaceChatMessage[]> {
  const res = await fetchChatHistory(masterSessionId, {
    signal,
    ...windowedHistoryQuery(),
  });
  if (signal?.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    throw err;
  }
  // Failed/aborted fetches must not become a successful `[]` — TanStack would
  // cache that empty array and Space chat would paint the blank welcome
  // (KAZI-588 R2).
  if (!res.success || res.data == null) {
    throw new Error(res.error ?? 'Failed to load space history');
  }
  const parsed = parseChatHistoryResponse(res.data);
  return mapSpaceHistoryMessages(parsed.rows, locale);
}

export async function hydrateSpaceHistoryMessages(
  masterSessionId: string,
  locale: string,
  ids: string[],
  signal?: AbortSignal
): Promise<SpaceChatMessage[]> {
  const capped = capHistoryHydrateIds(ids);
  if (capped.length === 0) return [];
  const res = await fetchChatHistory(masterSessionId, {
    signal,
    ...windowedHistoryQuery({ ids: capped.join(',') }),
  });
  if (!res.success || !res.data) return [];
  const parsed = parseChatHistoryResponse(res.data);
  return mapSpaceHistoryMessages(
    parsed.rows.filter((row) => row.content_pending !== true),
    locale
  );
}

/**
 * Window refetch must not clobber rows already hydrated by scroll.
 */
export function applySpaceHistoryWindowRows(
  previous: SpaceChatMessage[],
  incoming: SpaceChatMessage[]
): SpaceChatMessage[] {
  return applyHistoryWindowRows(
    previous,
    incoming,
    spaceMessageRowFingerprint
  );
}

/** Rows `useSpaceTurn` adds itself while a send is in flight (`user_<ms>` / `assistant_<ms>`). */
const LOCAL_SPACE_ROW_ID = /^(user|assistant)_\d+$/;

/**
 * KAZI-1530: keep the turn the page just sent when a history window has not caught up with it.
 *
 * `applySpaceHistoryWindowRows` keeps only incoming rows. The history-sync effect
 * re-applies the cached window on every fetch-state flip, so a window read before
 * the turn was saved (or the cached one, when the re-read after a send fails)
 * dropped the learner's answer and the reply — the page then showed the passage
 * card as the last, still-active message (kazispace-test ET-93).
 *
 * Local rows after the last row the window knows are kept until the window has
 * the server's own copy of them, counted per role: each newer server row of a
 * role replaces the earliest local row of that role (no duplicates). The backend
 * saves the learner's row before the reply (ET-93: 5.5 s apart), so a window can
 * hold the answer but not yet the grade — the local reply stays until it does
 * (#328 review 🟡).
 */
export function keepUnsyncedSpaceTail(
  previous: SpaceChatMessage[],
  incoming: SpaceChatMessage[],
  next: SpaceChatMessage[]
): SpaceChatMessage[] {
  if (previous.length === 0 || incoming.length === 0) return next;
  const incomingIds = new Set(incoming.map((row) => row.id));
  let lastKnown = -1;
  for (let index = previous.length - 1; index >= 0; index--) {
    if (incomingIds.has(previous[index].id)) {
      lastKnown = index;
      break;
    }
  }
  if (lastKnown < 0) return next;
  // Server rows the window has after that row, per role: each stands for one local row of the same role.
  const knownAt = incoming.findIndex((row) => row.id === previous[lastKnown].id);
  const newer: Record<string, number> = {};
  for (const row of incoming.slice(knownAt + 1)) newer[row.role] = (newer[row.role] ?? 0) + 1;
  const tail = previous
    .slice(lastKnown + 1)
    .filter((row) => LOCAL_SPACE_ROW_ID.test(row.id) && !incomingIds.has(row.id))
    .filter((row) => {
      if ((newer[row.role] ?? 0) > 0) {
        newer[row.role] -= 1;
        return false;
      }
      return true;
    });
  if (tail.length === 0) return next;
  // `next` may already carry some of these rows (e.g. a local reply kept by
  // `mergeSpaceMessagesAfterSend`): drop them there and re-append the tail in its own order.
  const tailIds = new Set(tail.map((row) => row.id));
  const kept = [...next.filter((row) => !tailIds.has(row.id)), ...tail];
  if (kept.length === previous.length && kept.every((row, index) => row === previous[index])) {
    return previous;
  }
  return kept;
}

export function mergeHydratedSpaceHistoryRows(
  previous: SpaceChatMessage[],
  hydrated: SpaceChatMessage[]
): SpaceChatMessage[] {
  return mergeHydratedHistoryRows(previous, hydrated);
}

/** Fingerprint for warm-switch row identity (skip replace when unchanged). */
export function spaceMessageRowFingerprint(message: SpaceChatMessage): string {
  return [
    message.id,
    message.serverMessageId ?? '',
    message.role,
    message.content,
    message.contentPending ? 'pending' : '',
    message.status ?? '',
    String(message.cards?.length ?? 0),
    String(message.nextActions?.length ?? 0),
    String(message.customComponents?.length ?? 0),
    // KAZI-651 Phase A review (PR #212): without these, a row that gains a
    // referral on a later fetch fingerprints identically to the
    // earlier one without it, so preserveSpaceMessageRows/warm-cache dedup
    // would keep the stale reference and silently drop the field.
    message.referral ? message.referral.agentId : '',
    // Phase C.1a: same lesson applied up front for the four new read-path
    // parity fields, instead of waiting for review to catch it again.
    message.intent ?? '',
    // Review (PR #216): a bare `citations?.length` doesn't catch two
    // same-length citation lists with different URLs -- join the actual
    // URLs so a content change is detected, not just a count change.
    message.citations ? message.citations.map((c) => c.url).join('\0') : '',
    message.capabilityId ?? '',
    // playbookId has three meaningfully different states (resolveSearchCapability):
    // undefined = BE omitted the field, null = unbound/general search, string =
    // bound playbook. A bare `?? ''` would collapse undefined and null together.
    message.playbookId === undefined
      ? ''
      : message.playbookId === null
        ? '\0null'
        : message.playbookId,
  ].join('\0');
}

/**
 * If revalidated history matches previous rows, return the previous array
 * (stable reference) so list reconciliation does not remount every bubble.
 */
export function preserveSpaceMessageRows(
  previous: SpaceChatMessage[],
  next: SpaceChatMessage[]
): SpaceChatMessage[] {
  if (
    previous.length === next.length &&
    previous.every(
      (row, index) =>
        spaceMessageRowFingerprint(row) ===
        spaceMessageRowFingerprint(next[index]!)
    )
  ) {
    return previous;
  }

  return next.map((message, index) => {
    const prev = previous[index];
    if (
      prev &&
      spaceMessageRowFingerprint(prev) === spaceMessageRowFingerprint(message)
    ) {
      return prev;
    }
    return message;
  });
}
