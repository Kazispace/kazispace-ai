import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

import { mapTurnContexts, resolveTurnContext } from '@/lib/chat/turn-context';
import { spaceMessageRowEqual } from '@/components/spaces/space-message-row';
import type { SpaceMessageRowProps } from '@/components/spaces/space-message-row';
import type { SpaceChatMessage } from '@/lib/spaces/turn';
import type { ChatNextAction } from '@/types/chat-envelope';

const practiceActions: ChatNextAction[] = [
  {
    type: 'et_next_practice',
    label: { zh: '再练一题', en: 'One more' },
    payload: 'one more',
  },
];

function msg(
  id: string,
  role: 'user' | 'assistant',
  content: string,
  extra: Partial<SpaceChatMessage> = {}
): SpaceChatMessage {
  return { id, role, content, ...extra };
}

function rowProps(
  message: SpaceChatMessage,
  overrides: Partial<SpaceMessageRowProps> = {}
): SpaceMessageRowProps {
  const noop = () => undefined;
  return {
    message,
    turn: {},
    locale: 'en',
    actionsDisabled: false,
    onRetryById: noop,
    onNextAction: noop,
    onFocusComposer: noop,
    onExamSelect: noop,
    onEtFormSubmit: noop,
    ...overrides,
  };
}

describe('KAZI-564 message row isolation', () => {
  it('precomputes the same turn context as per-row resolve', () => {
    const messages = [
      msg('a1', 'assistant', 'pick', { nextActions: practiceActions }),
      msg('u1', 'user', '再练一题'),
      msg('a2', 'assistant', 'ok', { nextActions: practiceActions }),
    ];
    const mapped = mapTurnContexts(messages);
    expect(mapped).toHaveLength(3);
    mapped.forEach((ctx, index) => {
      expect(ctx).toEqual(resolveTurnContext(messages, index));
    });
    // Answered below ⇒ no longer active; the latest turn's actions stay active.
    expect(mapped[0]?.activeNextActions).toBeUndefined();
    expect(mapped[2]?.activeNextActions).toBe(practiceActions);
  });

  it('append/patch of row N does not break equality of stable N-1 rows', () => {
    const first = msg('a1', 'assistant', 'hello');
    const second = msg('u1', 'user', 'hi');
    const handlers = {
      onRetryById: () => undefined,
      onNextAction: () => undefined,
      onFocusComposer: () => undefined,
      onExamSelect: () => undefined,
      onEtFormSubmit: () => undefined,
    };

    const prevFirst = rowProps(first, handlers);
    const nextFirst = rowProps(first, handlers);
    expect(spaceMessageRowEqual(prevFirst, nextFirst)).toBe(true);

    const patchedSecond = { ...second, status: 'failed' as const };
    const prevSecond = rowProps(second, handlers);
    const nextSecond = rowProps(patchedSecond, handlers);
    expect(spaceMessageRowEqual(prevSecond, nextSecond)).toBe(false);

    // KAZI-1041: appending a turn moves `latestTurn` off the old last row, so
    // that row MUST re-render (its form freezes) even though its message is stable.
    expect(
      spaceMessageRowEqual(
        rowProps(first, { ...handlers, turn: { latestTurn: true } }),
        rowProps(first, { ...handlers, turn: { latestTurn: false } })
      )
    ).toBe(false);

    const appended = msg('a2', 'assistant', 'new');
    expect(spaceMessageRowEqual(prevFirst, rowProps(first, handlers))).toBe(
      true
    );
    expect(appended.id).toBe('a2');
  });

  it('Space and Clinic lists no longer scan history inside map', () => {
    const spacePane = readFileSync(
      path.resolve(__dirname, '../../components/spaces/space-chat-pane.tsx'),
      'utf8'
    );
    const spaceList = readFileSync(
      path.resolve(
        __dirname,
        '../../components/spaces/space-message-static-rows.tsx'
      ),
      'utf8'
    );
    const clinicPane = readFileSync(
      path.resolve(__dirname, '../../components/clinic/clinic-shell.tsx'),
      'utf8'
    );
    const clinicList = readFileSync(
      path.resolve(
        __dirname,
        '../../components/clinic/clinic-message-static-rows.tsx'
      ),
      'utf8'
    );
    expect(spacePane).toMatch(/mapTurnContexts/);
    expect(spacePane).toMatch(/SpaceMessageList/);
    expect(spacePane).not.toMatch(/resolveTurnContext\(/);
    expect(spaceList).toMatch(/SpaceMessageRow/);
    expect(spaceList).not.toMatch(/resolveTurnContext\(/);
    expect(clinicPane).toMatch(/mapTurnContexts/);
    expect(clinicPane).toMatch(/ClinicMessageList/);
    expect(clinicPane).not.toMatch(/resolveTurnContext\(/);
    expect(clinicList).toMatch(/ClinicMessageRow/);
    expect(clinicList).not.toMatch(/resolveTurnContext\(/);
  });
});
