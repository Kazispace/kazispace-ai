import { describe, expect, it } from 'vitest';

import {
  hydrateTransportPayloadUserLabels,
  mapTurnContexts,
  resolveActiveNextActions,
  resolveTurnContext,
} from '@/lib/chat/turn-context';
import type { ChatNextAction } from '@/types/chat-envelope';

const actions: ChatNextAction[] = [
  {
    type: 'task_select',
    label: { zh: '口语练习', en: 'Speaking practice' },
    payload: '__task:speaking',
  },
  {
    type: 'task_select',
    label: { zh: '写作练习', en: 'Writing practice' },
    payload: '__task:writing',
  },
];

describe('turn context (KAZI-564, KAZI-1564)', () => {
  it('deactivates pending CTAs after a user reply', () => {
    const messages = [
      { role: 'assistant', content: '', nextActions: actions },
      { role: 'user', content: 'picked' },
    ];
    expect(resolveActiveNextActions(messages, 0)).toBeUndefined();
    expect(resolveActiveNextActions([messages[0]!], 0)).toEqual(actions);
  });

  it('precomputes the same context as per-row resolve, and marks the latest turn', () => {
    const messages = [
      { role: 'assistant', content: 'pick', nextActions: actions },
      { role: 'user', content: 'Speaking practice' },
      { role: 'assistant', content: 'ok' },
    ];
    const mapped = mapTurnContexts(messages);
    mapped.forEach((ctx, index) => expect(ctx).toEqual(resolveTurnContext(messages, index)));
    expect(mapped.map((ctx) => ctx.latestTurn)).toEqual([false, false, true]);
  });

  it('carries no CV strategy choice any more', () => {
    const ctx = resolveTurnContext([{ role: 'assistant', content: 'x', nextActions: actions }], 0);
    expect(Object.keys(ctx).sort()).toEqual(['activeNextActions', 'etFormPrefill', 'latestTurn']);
  });

  it('hydrates a persisted transport payload to its label (P2-5)', () => {
    const messages = [
      { role: 'assistant', content: 'pick', nextActions: actions },
      { role: 'user', content: '__task:writing' },
    ];
    expect(hydrateTransportPayloadUserLabels(messages, 'zh')[1]?.content).toBe('写作练习');
  });

  it('hydrates an unknown transport payload to the fallback label (KAZI-469)', () => {
    const messages = [
      { role: 'assistant', content: 'pick', nextActions: [] },
      { role: 'user', content: '__strategy:missing' },
    ];
    expect(hydrateTransportPayloadUserLabels(messages, 'zh')[1]?.content).toBe('已选择');
    expect(hydrateTransportPayloadUserLabels(messages, 'en')[1]?.content).toBe('Selected');
  });
});
