/**
 * @vitest-environment jsdom
 *
 * KAZI-1695 — the ability in Exam's Passport mode (`variant="passport"`), rendered for real with the zh messages.
 * kazispace-ui Exam 0.17.3 "Ability": overall, writing and speaking (current, latest, dimensions), the weakest
 * points (name · mastery · attempts); read-only. Not in Passport mode: the trend, the "last N" range, the trend
 * line and the skill-area prefix (the English Space's panel keeps them). Try again is `common.tryAgain`, not pinned
 * here: it reads the same as `states.retry` in every locale, so no test of the text could tell them apart.
 * Review R1 on kazispace-ai #380 found the first version rendered all of them, unseen because the panel's test
 * mocked this component; this file pins what Passport mode shows.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import { mergeMessages } from '@/lib/i18n/merge-messages';
import type { EnglishAbilityState } from '@/hooks/use-english-ability';
import type { EnglishAbility } from '@/types/english-ability';

import fixture from '@/lib/english-tutor/__fixtures__/kazi1067_ability_response.json';

let nextState: EnglishAbilityState = { kind: 'loading' };
vi.mock('@/hooks/use-english-ability', () => ({
  useEnglishAbility: () => ({ state: nextState, refetch: vi.fn() }),
}));

import { EnglishAbilitySection } from '@/components/spaces/panels/english-ability-section';

const messages = mergeMessages(en, zh) as AbstractIntlMessages;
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

const WEAK = [
  {
    tag: 'g.tense',
    skill_area: 'grammar',
    p_mastery: 0.23,
    obs_count: 4,
    label: { zh: '时态', en: 'Tense' },
    action: { type: 'et_next_practice', label: '练这个', payload: {} },
  },
];
const populated = (): EnglishAbilityState => ({
  kind: 'ready',
  ability: { ...(fixture.populated as unknown as EnglishAbility), weak_tags: WEAK } as unknown as EnglishAbility,
});

function render(state: EnglishAbilityState, variant?: 'panel' | 'passport') {
  nextState = state;
  act(() => {
    root.render(
      <NextIntlClientProvider locale="zh" messages={messages} timeZone="UTC">
        <EnglishAbilitySection variant={variant} />
      </NextIntlClientProvider>
    );
  });
  return container.textContent ?? '';
}

describe('the ability in Passport mode (Exam 0.17.3)', () => {
  it('shows overall, per skill (current, latest, dimensions) and the weakest points', () => {
    const text = render(populated(), 'passport');
    expect(text).toContain('3.94'); // overall
    expect(text).toContain('3.89'); // writing current
    expect(text).toContain('最近一次4.33');
    expect(text).toContain('任务回应'); // a dimension, the server's own name
    expect(text).toContain('时态');
    expect(text).toContain('掌握度 23%');
    expect(text).toContain('4 次练习');
  });

  it('leaves out the trend, the "last N" range, the trend line and the skill-area prefix', () => {
    const text = render(populated(), 'passport');
    expect(text).not.toContain('上升');
    expect(text).not.toContain('前期均值');
    expect(container.querySelector('svg')).toBeNull();
    expect(text).not.toContain('语法 · ');
    expect(container.querySelector('button')).toBeNull();
  });

  it('the English Space panel (the default) still has them', () => {
    const text = render(populated());
    expect(text).toContain('上升');
    expect(text).toContain('前期均值 3.33 → 近期均值 3.89（+0.56）');
    expect(container.querySelector('svg')).not.toBeNull();
    expect(text).toContain('语法 · ');
  });
});
