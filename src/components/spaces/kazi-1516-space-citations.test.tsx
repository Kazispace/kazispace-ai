/**
 * @vitest-environment jsdom
 *
 * KAZI-1516 — a search reply's sources show in a Space, as they already do in Clinic. The turn parser kept
 * `citations` on the Space message (`src/lib/spaces/turn.ts`), but the Space row never passed them to the
 * bubble, so a `web_search` / `research` reply in a Space showed its text with no 「来源 · N」 list.
 * Decision: the session user picked "显示" on 2026-11-29 (option text written by the agent).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) =>
    Object.assign((key: string) => (ns ? `${ns}.${key}` : key), { has: () => false }),
  useLocale: () => 'zh',
}));

import { SpaceMessageRow } from '@/components/spaces/space-message-row';
import { mapSpaceHistoryMessages, type SpaceChatMessage } from '@/lib/spaces/turn';

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(message: SpaceChatMessage) {
  const noop = () => undefined;
  act(() =>
    root.render(
      <SpaceMessageRow
        message={message}
        strategy={{ latestTurn: true }}
        locale="zh"
        actionsDisabled={false}
        onRetryById={noop}
        onNextAction={noop}
        onFocusComposer={noop}
        onExamSelect={noop}
        onEtFormSubmit={noop}
        onJobCardClick={noop}
      />
    )
  );
}

const CITATIONS = [
  { title: '成都天府软件园官方网站', url: 'https://example.org/a' },
  { title: 'OPC 社区入驻攻略', url: 'https://example.org/b' },
];

describe('Space row: search sources (KAZI-1516)', () => {
  it('shows the sources list with its count and links', () => {
    render({
      id: 'assistant_1',
      role: 'assistant',
      content: '入驻条件：最长一年免租期。',
      citations: CITATIONS,
      streamComplete: true,
    } as SpaceChatMessage);
    const list = container.querySelector('[data-citation-list]');
    expect(list).not.toBeNull();
    expect(list!.textContent).toContain('chat.sources');
    expect(list!.textContent).toContain('· 2');
    const links = Array.from(list!.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['https://example.org/a', 'https://example.org/b']);
  });

  it('shows no sources block when the reply has none', () => {
    render({
      id: 'assistant_2',
      role: 'assistant',
      content: '你好',
      streamComplete: true,
    } as SpaceChatMessage);
    expect(container.querySelector('[data-citation-list]')).toBeNull();
  });

  it('shows the sources of a row loaded from history (reload path)', () => {
    const [row] = mapSpaceHistoryMessages([
      {
        id: 'm_hist_1',
        role: 'assistant',
        content: '入驻条件：最长一年免租期。',
        assistant_response: {
          content: '入驻条件：最长一年免租期。',
          custom_components: [{ type: 'citation_list', items: CITATIONS }],
        },
      },
    ]);
    render({ ...row, streamComplete: true } as SpaceChatMessage);
    const list = container.querySelector('[data-citation-list]');
    expect(list).not.toBeNull();
    expect(list!.querySelectorAll('a')).toHaveLength(2);
  });

  it('labels an untitled source with its domain and keeps repeated URLs', () => {
    render({
      id: 'assistant_3',
      role: 'assistant',
      content: 'ok',
      citations: [
        { title: '', url: 'https://www.example.org/a' },
        { title: 'Same page', url: 'https://example.org/b' },
        { title: 'Same page again', url: 'https://example.org/b' },
      ],
      streamComplete: true,
    } as SpaceChatMessage);
    const links = Array.from(container.querySelectorAll('[data-citation-list] a'));
    expect(links.map((a) => a.textContent)).toEqual(['example.org', 'Same page', 'Same page again']);
  });
});
