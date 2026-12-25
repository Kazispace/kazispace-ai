/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

import { ChatInput } from '@/components/chat/chat-input';
import { StarterExampleStrip } from '@/components/spaces/starter-prompts-bar';
import {
  PERSONAL_WAIT_MS,
  personalItemsFrom,
  startersPath,
  usePersonalStarters,
  type ChatStartersOut,
  type PersonalStartersState,
} from '@/lib/spaces/starter-prompts/personal';
import type { SpaceStarterConfig } from '@/lib/spaces/starter-prompts/types';
import { useUIStore } from '@/lib/store';

/**
 * KAZI-1774 — personal starter examples (kazispace-ui Starter prompts "Personal examples" + "Data",
 * Composer "Suggestion"; client contract 2.23.0 `GET /api/v1/me/starters`).
 */
const ITEMS = [
  { text: 'Help me describe a long night shift in English', short: 'Night shift' },
  { text: 'Quiz me on hospital words', short: 'Hospital words' },
  { text: 'Correct my email to a patient', short: 'Patient email' },
];

const CFG: SpaceStarterConfig = {
  enabled: true,
  capabilities: [],
  examples: [
    { id: 'a', promptKey: 'static.prompt.a', shortLabelKey: 'static.short.a', priority: 1 },
    { id: 'b', promptKey: 'static.prompt.b', shortLabelKey: 'static.short.b', priority: 2 },
  ],
};

let root: Root;
let host: HTMLDivElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  useUIStore.setState({ composerDrafts: {}, composerInsert: null, toast: null });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('reading the answer', () => {
  it('builds the path: no space_id for the main chat, locale always', () => {
    expect(startersPath(null, 'zh')).toBe('/api/v1/me/starters?locale=zh');
    expect(startersPath('abc-1', 'en')).toBe('/api/v1/me/starters?space_id=abc-1&locale=en');
  });

  it('only a personal answer with items counts', () => {
    expect(personalItemsFrom({ source: 'personal', reason: null, items: ITEMS })).toEqual(ITEMS);
    expect(personalItemsFrom({ source: 'none', reason: 'miss', items: [] })).toBeNull();
    expect(personalItemsFrom({ source: 'personal', reason: null, items: [] })).toBeNull();
    expect(
      personalItemsFrom({ source: 'personal', reason: null, items: [{ text: ' ', short: 'x' }] })
    ).toBeNull();
    // An older value or anything unknown is the static fallback, never shown as personal.
    expect(
      personalItemsFrom({ source: 'growth' as 'personal', reason: null, items: ITEMS })
    ).toBeNull();
    expect(personalItemsFrom(null)).toBeNull();
  });
});

describe('usePersonalStarters', () => {
  function Probe(props: {
    enabled: boolean;
    fetcher: (path: string, signal: AbortSignal) => Promise<ChatStartersOut | null>;
    onState: (s: PersonalStartersState) => void;
  }) {
    const s = usePersonalStarters('sp1', 'en', props.enabled, props.fetcher);
    props.onState(s);
    return null;
  }

  it('settles on the personal set when it answers in time', async () => {
    const states: PersonalStartersState[] = [];
    const fetcher = vi.fn(
      async (_path: string, _signal: AbortSignal): Promise<ChatStartersOut | null> => ({
        source: 'personal',
        reason: null,
        items: ITEMS,
      })
    );
    await act(async () => {
      root.render(<Probe enabled fetcher={fetcher} onState={(s) => states.push(s)} />);
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe('/api/v1/me/starters?space_id=sp1&locale=en');
    expect(states[0]).toEqual({ status: 'waiting' });
    expect(states.at(-1)).toEqual({ status: 'settled', items: ITEMS });
  });

  it('a slow answer settles on the static set and is not swapped in later', async () => {
    vi.useFakeTimers();
    const states: PersonalStartersState[] = [];
    let resolve!: (v: ChatStartersOut) => void;
    let signal!: AbortSignal;
    const fetcher = vi.fn(
      (_p: string, s: AbortSignal) =>
        new Promise<ChatStartersOut>((r) => {
          signal = s;
          resolve = r;
        })
    );
    act(() => {
      root.render(<Probe enabled fetcher={fetcher} onState={(s) => states.push(s)} />);
    });
    await act(async () => {
      vi.advanceTimersByTime(PERSONAL_WAIT_MS);
    });
    expect(states.at(-1)).toEqual({ status: 'settled', items: null });
    expect(signal.aborted).toBe(true);
    await act(async () => {
      resolve({ source: 'personal', reason: null, items: ITEMS });
    });
    expect(states.at(-1)).toEqual({ status: 'settled', items: null });
  });

  it('none, an error, or disabled ⇒ the static set; disabled sends nothing', async () => {
    const states: PersonalStartersState[] = [];
    await act(async () => {
      root.render(
        <Probe
          enabled
          fetcher={async () => ({ source: 'none', reason: 'miss', items: [] })}
          onState={(s) => states.push(s)}
        />
      );
    });
    expect(states.at(-1)).toEqual({ status: 'settled', items: null });

    await act(async () => {
      root.render(
        <Probe
          enabled
          fetcher={async () => {
            throw new Error('boom');
          }}
          onState={(s) => states.push(s)}
        />
      );
    });
    expect(states.at(-1)).toEqual({ status: 'settled', items: null });

    const fetcher = vi.fn(async () => null);
    act(() => root.unmount());
    root = createRoot(host);
    const off: PersonalStartersState[] = [];
    await act(async () => {
      root.render(<Probe enabled={false} fetcher={fetcher} onState={(s) => off.push(s)} />);
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(off[0]).toEqual({ status: 'settled', items: null });
  });
});

describe('the examples strip', () => {
  it('shows the personal examples instead of the static ones and sends the full request', () => {
    const sent: string[] = [];
    act(() => {
      root.render(
        <StarterExampleStrip
          cfg={CFG}
          panelId="p"
          collapsed={false}
          onToggleCollapsed={() => undefined}
          onSendExample={(t) => sent.push(t)}
          personal={ITEMS}
        />
      );
    });
    const labels = Array.from(host.querySelectorAll('[role="region"] button')).map((b) => b.textContent);
    expect(labels).toEqual(['Night shift', 'Hospital words', 'Patient email', 'starter.collapse']);
    act(() => (host.querySelector('[role="region"] button') as HTMLButtonElement).click());
    expect(sent).toEqual(['Help me describe a long night shift in English']);
  });

  it('without personal examples it shows the static ones as before', () => {
    act(() => {
      root.render(
        <StarterExampleStrip
          cfg={CFG}
          panelId="p"
          collapsed={false}
          onToggleCollapsed={() => undefined}
          onSendExample={() => undefined}
          personal={null}
        />
      );
    });
    const labels = Array.from(host.querySelectorAll('[role="region"] button')).map((b) => b.textContent);
    expect(labels).toEqual(['static.short.a', 'static.short.b', 'starter.collapse']);
  });
});

describe('the composer suggestion', () => {
  function mount(suggestion: string | null, onSend: (m: string) => void = () => undefined) {
    act(() => {
      root.render(
        <ChatInput onSend={onSend} composerTarget="space" placeholder="Ask anything" suggestion={suggestion} />
      );
    });
  }
  function textarea(): HTMLTextAreaElement {
    const el = host.querySelector('textarea');
    if (!el) throw new Error('no textarea');
    return el;
  }
  function press(key: string, init: KeyboardEventInit = {}) {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    act(() => {
      textarea().dispatchEvent(ev);
    });
    return ev;
  }
  function type(value: string) {
    const el = textarea();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  it('shows the suggestion as the placeholder, and the usual one without it', () => {
    mount(ITEMS[0].text);
    expect(textarea().placeholder).toBe(ITEMS[0].text);
    mount(null);
    expect(textarea().placeholder).toBe('Ask anything');
  });

  it('Tab in the empty input fills the suggestion and sends nothing', () => {
    const onSend = vi.fn();
    mount(ITEMS[0].text, onSend);
    const ev = press('Tab');
    expect(ev.defaultPrevented).toBe(true);
    expect(textarea().value).toBe(ITEMS[0].text);
    expect(onSend).not.toHaveBeenCalled();
    // A second Tab now has text in the input: it keeps its usual meaning.
    expect(press('Tab').defaultPrevented).toBe(false);
  });

  it('Tab with text, Shift+Tab, or no suggestion keeps its usual meaning', () => {
    mount(ITEMS[0].text);
    type('hello');
    expect(press('Tab').defaultPrevented).toBe(false);
    expect(textarea().value).toBe('hello');

    mount(ITEMS[0].text);
    type('');
    expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(false);
    expect(textarea().value).toBe('');

    mount(null);
    expect(press('Tab').defaultPrevented).toBe(false);
    expect(textarea().value).toBe('');
  });
});
