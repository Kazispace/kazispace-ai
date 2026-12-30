import { describe, expect, it } from 'vitest';

import { CLINIC_STARTER_CONFIG } from '@/lib/clinic/starter-prompts/config';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

import {
  assertStarterAllowlist,
  isStarterConfigRenderable,
  resolveStarterCollapsed,
  resolveStarterConfig,
  STARTER_BY_TEMPLATE,
  starterCollapseStorageKey,
  TEMPLATE_ALLOWLIST,
} from '@/lib/spaces/starter-prompts/config';
import type { SpaceStarterConfig } from '@/lib/spaces/starter-prompts/types';

describe('resolveStarterConfig (KAZI-240)', () => {
  it('returns sorted configs for the official templates', () => {
    for (const id of Object.keys(STARTER_BY_TEMPLATE)) {
      const cfg = resolveStarterConfig(id, { assertInDev: true });
      expect(cfg).not.toBeNull();
      expect(cfg!.capabilities.length).toBeGreaterThan(0);
      expect(cfg!.examples.length).toBeGreaterThan(0);
    }
  });

  it('returns null for unknown template', () => {
    expect(resolveStarterConfig('stock_analysis')).toBeNull();
  });

  it('treats enabled+empty as not renderable', () => {
    expect(
      isStarterConfigRenderable({
        enabled: true,
        capabilities: [],
        examples: [],
      })
    ).toBe(false);
    expect(
      isStarterConfigRenderable({
        enabled: false,
        capabilities: [
          {
            id: 'x',
            labelKey: 'a',
            insertTextKey: 'b',
            priority: 1,
          },
        ],
        examples: [],
      })
    ).toBe(false);
  });

  it('blank never advertises search/research capability ids', () => {
    const cfg = resolveStarterConfig('blank_conversation')!;
    const ids = [
      ...cfg.capabilities.map((c) => c.capability_id),
      ...cfg.examples.map((e) => e.capability_id),
    ];
    expect(ids.every((id) => id === 'generic_chat')).toBe(true);
    expect(TEMPLATE_ALLOWLIST.blank_conversation).toEqual(['generic_chat']);
  });

  // ❌ Former (PRD §6.2): job_sprint had CV / interview / job-match chips.
  // ✅ KAZI-1564: an old job sprint opens as a plain chat with no starter prompts.
  it('has no job_sprint starters', () => {
    expect(resolveStarterConfig('job_sprint')).toBeNull();
    expect(Object.keys(TEMPLATE_ALLOWLIST)).not.toContain('job_sprint');
  });

  it('assertStarterAllowlist throws on out-of-allowlist id', () => {
    expect(() =>
      assertStarterAllowlist('blank_conversation', {
        enabled: true,
        capabilities: [
          {
            id: 'bad',
            labelKey: 'x',
            insertTextKey: 'y',
            capability_id: 'web_search',
            priority: 1,
          },
        ],
        examples: [],
      })
    ).toThrow(/web_search/);
  });
});

describe('resolveStarterCollapsed (scheme A)', () => {
  it('defaults expanded with no preference and no user message', () => {
    expect(
      resolveStarterCollapsed({ hasUserMessage: false, stored: null })
    ).toBe(false);
  });

  it('defaults collapsed with no preference after first user message', () => {
    expect(
      resolveStarterCollapsed({ hasUserMessage: true, stored: null })
    ).toBe(true);
  });

  it('respects manual expand even when user messages exist', () => {
    expect(
      resolveStarterCollapsed({ hasUserMessage: true, stored: false })
    ).toBe(false);
  });

  it('respects manual collapse', () => {
    expect(
      resolveStarterCollapsed({ hasUserMessage: false, stored: true })
    ).toBe(true);
  });

  it('storage key is per spaceId', () => {
    expect(starterCollapseStorageKey('sp_1')).toBe('ks.starter.sp_1.collapsed');
  });
});

// KAZI-1830, kazispace-ui Starter prompts 0.5: an example is sent at once, so it never needs pasted
// text. Text the user pastes goes through a chip, which only fills the composer.
describe('examples are complete requests (Starter prompts 0.5, KAZI-1830)', () => {
  const sets: { namespace: 'spaces' | 'clinic'; config: SpaceStarterConfig }[] = [
    ...Object.values(STARTER_BY_TEMPLATE).map((config) => ({ namespace: 'spaces' as const, config })),
    { namespace: 'clinic', config: CLINIC_STARTER_CONFIG },
  ];
  const lookup = (messages: Record<string, unknown>, path: string): unknown =>
    path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);

  for (const [locale, messages] of Object.entries({ en, zh })) {
    it(`no ${locale} example ends with a colon or a line break`, () => {
      const texts = sets.flatMap(({ namespace, config }) =>
        config.examples.map((example) => lookup(messages, `${namespace}.${example.promptKey}`))
      );
      expect(texts.length).toBeGreaterThan(0);
      for (const text of texts) {
        expect(typeof text).toBe('string');
        expect(text as string).not.toMatch(/[:：]\s*$|\n\s*$/);
      }
    });
  }
});
