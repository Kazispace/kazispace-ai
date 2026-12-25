/**
 * @vitest-environment jsdom
 *
 * KAZI-1772 (kazispace-ui Chat reply 0.1.11): a look-up reply's sources are folded under "Sources · N", and the
 * latest look-up reply has `English` · `中文` at the top of its bubble. Choosing one saves it, then sends a fixed
 * sentence as the user; the server answers the latest question again in that language.
 * Requested by the session user: 「是否可以在返回结果的气泡顶部放置一个"默认英文，默认中文"的选项」 and
 * 「用户选择中文，默认用户输入了 "用中文返回结果"，后端要重新响应」.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) =>
    Object.assign((key: string) => (ns ? `${ns}.${key}` : key), { has: () => false }),
  useLocale: () => 'zh',
}));

const patchMe = vi.fn();
vi.mock('@/lib/api-client', () => ({
  patchMe: (...args: unknown[]) => patchMe(...args),
  getMe: vi.fn(),
}));

import { ANSWER_LANGUAGE_SENTENCES } from '@/components/clinic/answer-language-choice';
import { MessageBubble } from '@/components/clinic/message-bubble';
import { SpaceMessageRow } from '@/components/spaces/space-message-row';
import type { SpaceChatMessage } from '@/lib/spaces/turn';
import { useAuthStore, useUIStore } from '@/lib/store';
import type { ChatNextAction, User } from '@/types';

const USER: User = {
  id: '7',
  displayName: 'U',
  createdAt: '',
  updatedAt: '',
  preferencesUpdatedAt: 'T1',
};

const SEARCH_REPLY = {
  id: 'assistant_1',
  role: 'assistant',
  content: 'The base opens at 7:30.',
  capabilityId: 'web_search',
  citations: [
    { title: 'Panda Base', url: 'https://example.org/a' },
    { title: 'Visitor guide', url: 'https://example.org/b' },
  ],
  streamComplete: true,
} as SpaceChatMessage;

const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

let container: HTMLDivElement;
let root: Root;
let sent: ChatNextAction[];

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  patchMe.mockReset();
  sent = [];
  useUIStore.setState({ toast: null });
  useAuthStore.setState({ isLoggedIn: true, user: { ...USER } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(message: SpaceChatMessage, { latestTurn = true, actionsDisabled = false } = {}) {
  const noop = () => undefined;
  act(() =>
    root.render(
      <SpaceMessageRow
        message={message}
        turn={{ latestTurn }}
        locale="zh"
        actionsDisabled={actionsDisabled}
        onRetryById={noop}
        onNextAction={(a) => sent.push(a)}
        onFocusComposer={noop}
        onExamSelect={noop}
        onEtFormSubmit={noop}
      />
    )
  );
}

const choice = () => container.querySelector('[data-testid="answer-language-choice"]');
const option = (c: 'en' | 'zh') =>
  container.querySelector(`[data-testid="answer-language-${c}"]`) as HTMLButtonElement;

describe('KAZI-1772 folded sources', () => {
  it('starts folded, with the count on its line', () => {
    render(SEARCH_REPLY);
    const toggle = container.querySelector('[data-testid="citation-list-toggle"]') as HTMLButtonElement;
    expect(toggle.textContent).toContain('chat.sources');
    expect(toggle.textContent).toContain('· 2');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect((container.querySelector('[data-citation-list] ul') as HTMLElement).hidden).toBe(true);
  });

  it('opens on tap and folds again on the next tap', () => {
    render(SEARCH_REPLY);
    const toggle = container.querySelector('[data-testid="citation-list-toggle"]') as HTMLButtonElement;
    const list = () => container.querySelector('[data-citation-list] ul') as HTMLElement;
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(list().hidden).toBe(false);
    expect(list().id).toBe(toggle.getAttribute('aria-controls'));
    act(() => toggle.click());
    expect(list().hidden).toBe(true);
  });
});

describe('KAZI-1772 answer-language choice', () => {
  it('shows on the latest look-up reply, English highlighted by default', () => {
    render(SEARCH_REPLY);
    expect(choice()?.getAttribute('aria-label')).toBe('chat.answerLanguage.label');
    expect(option('en').getAttribute('aria-pressed')).toBe('true');
    expect(option('zh').getAttribute('aria-pressed')).toBe('false');
    // It sits at the top of the bubble, above the text.
    const bubbleText = container.textContent ?? '';
    expect(bubbleText.indexOf('chat.answerLanguage.en')).toBeLessThan(bubbleText.indexOf('The base opens'));
  });

  it('highlights the saved choice', () => {
    useAuthStore.setState({ isLoggedIn: true, user: { ...USER, searchPrefs: { deep: true, answerLanguage: 'zh' } } });
    render(SEARCH_REPLY);
    expect(option('zh').getAttribute('aria-pressed')).toBe('true');
  });

  it('also reads a history row by its intent', () => {
    render({ ...SEARCH_REPLY, capabilityId: undefined, intent: 'research' } as SpaceChatMessage);
    expect(choice()).not.toBeNull();
  });

  it('is not shown on an earlier reply, a reply that is not a look-up, or when signed out', () => {
    render(SEARCH_REPLY, { latestTurn: false });
    expect(choice()).toBeNull();
    render({ ...SEARCH_REPLY, capabilityId: undefined, citations: undefined } as SpaceChatMessage);
    expect(choice()).toBeNull();
    useAuthStore.setState({ isLoggedIn: false, user: null });
    render(SEARCH_REPLY);
    expect(choice()).toBeNull();
    // Signed out, sources still fold.
    expect(container.querySelector('[data-testid="citation-list-toggle"]')).not.toBeNull();
  });

  it('choosing 中文 saves it, then sends 用中文返回结果 as the user', async () => {
    patchMe.mockResolvedValue({
      success: true,
      data: { ...USER, searchPrefs: { deep: true, answerLanguage: 'zh' }, preferencesUpdatedAt: 'T2' },
    });
    render(SEARCH_REPLY);
    act(() => option('zh').click());
    expect(option('zh').getAttribute('aria-pressed')).toBe('true');
    expect(sent).toEqual([]);
    await flush();
    expect(patchMe.mock.calls[0][0].preferences).toEqual({ search: { answer_language: 'zh' } });
    expect(sent).toHaveLength(1);
    expect(sent[0].payload).toBe('用中文返回结果');
    expect(sent[0].path).toBeUndefined();
    expect(useAuthStore.getState().user?.preferencesUpdatedAt).toBe('T2');
  });

  it('the sentences are fixed and match the server', () => {
    expect(ANSWER_LANGUAGE_SENTENCES).toEqual({ zh: '用中文返回结果', en: 'Answer in English' });
  });

  it('a failed save puts the highlight back, says so, and sends nothing', async () => {
    patchMe.mockResolvedValue({ success: false, errorCode: 'VALIDATION_ERROR', status: 422 });
    render(SEARCH_REPLY);
    act(() => option('zh').click());
    await flush();
    expect(option('en').getAttribute('aria-pressed')).toBe('true');
    expect(sent).toEqual([]);
    expect(useUIStore.getState().toast).toEqual({ message: 'chat.answerLanguage.failed', type: 'error' });
  });

  it('tapping the highlighted option does nothing', async () => {
    render(SEARCH_REPLY);
    act(() => option('en').click());
    await flush();
    expect(patchMe).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it('cannot be tapped while a reply is being made', () => {
    render(SEARCH_REPLY, { actionsDisabled: true });
    expect(option('zh').disabled).toBe(true);
  });

  it('is already there, disabled, while the text is still being revealed (no jump when it ends)', () => {
    const bubble = (streamComplete: boolean) =>
      act(() =>
        root.render(
          <MessageBubble
            role="assistant"
            content="The base opens at 7:30."
            capabilityId="web_search"
            locale="zh"
            streamComplete={streamComplete}
            onAnswerLanguage={() => undefined}
          />
        )
      );
    bubble(false);
    expect(choice()).not.toBeNull();
    expect(option('zh').disabled).toBe(true);
    bubble(true);
    expect(option('zh').disabled).toBe(false);
  });
});
