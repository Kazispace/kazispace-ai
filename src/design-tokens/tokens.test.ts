import { describe, expect, it } from 'vitest';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import tokens from './tokens.resolved.json';
import config from '../../tailwind.config';

// KAZI-1086: the Tailwind colours must come from the shared design tokens.
const MAPPED: Record<string, string> = {
  'primary.DEFAULT': 'color.action.primary',
  'primary.dark': 'color.action.primary-pressed',
  'kazi.navy': 'color.brand.navy',
  'kazi.navy2': 'color.navy.800',
  'kazi.brand-accent': 'color.brand.accent',
  'tab-bar.bg': 'color.tab-bar.bg',
  'tab-bar.border': 'color.tab-bar.border',
  'tab-bar.item': 'color.tab-bar.item',
  'tab-bar.item-active': 'color.tab-bar.item-active',
  'tab-bar.icon-active': 'color.action.on-primary',
  'feedback-error': 'color.feedback.error',
  'clinic-bubble': 'color.chat.assistant-bg',
  'agent-bubble': 'color.chat.specialist-bg',
  'user-bubble': 'color.chat.user-bg',
  'user-bubble-border': 'color.chat.user-border',
  'workspace.bg': 'color.bg.page',
  'workspace.sidebar': 'color.bg.surface',
  'workspace.panel': 'color.bg.surface',
  'workspace.header': 'color.bg.header',
  'workspace.border': 'color.border.default',
  'workspace.text': 'color.text.primary',
  'workspace.secondary': 'color.text.secondary',
  'workspace.muted': 'color.text.muted',
  'workspace.placeholder': 'color.text.placeholder',
  'workspace.hover': 'color.bg.hover',
  'workspace.active': 'color.bg.selected',
  'workspace.input': 'color.bg.surface',
  'workspace.accent': 'color.action.primary',
  // KAZI-1512 (kazispace-ui D48, tokens 0.4): Radio's own dark look.
  'radio.bg-top': 'color.radio.bg-top',
  'radio.bg-bottom': 'color.radio.bg-bottom',
  'radio.surface': 'color.radio.surface',
  'radio.surface-raised': 'color.radio.surface-raised',
  'radio.bar': 'color.radio.bar',
  'radio.text': 'color.radio.text-primary',
  'radio.secondary': 'color.radio.text-secondary',
  'radio.muted': 'color.radio.text-muted',
  'radio.accent-start': 'color.radio.accent-start',
  'radio.accent-end': 'color.radio.accent-end',
  'radio.on-accent': 'color.radio.on-accent',
  'radio.ring': 'color.radio.accent-ring',
  'radio.progress': 'color.radio.progress-fill',
  'radio.recording': 'color.radio.recording',
  'radio.recording-ring': 'color.radio.recording-ring',
  'radio.now': 'color.radio.now-playing',
};

const colors = (config.theme?.extend?.colors ?? {}) as Record<string, unknown>;
const lookup = (path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], colors);

describe('design tokens → Tailwind colours', () => {
  it.each(Object.entries(MAPPED))('%s comes from %s', (twPath, tokenPath) => {
    const token = (tokens as unknown as Record<string, { value: string }>)[tokenPath];
    expect(token, `token ${tokenPath} missing from tokens.resolved.json`).toBeDefined();
    expect(token.value).toMatch(/^#[0-9A-F]{6}$/i);
    expect(lookup(twPath)).toBe(token.value);
  });
});

// KAZI-1552 (kazispace-ui D54): the mobile tab bar is Radio's dark bar on every page, not the old sand.
describe('mobile tab bar colours (D54)', () => {
  it('the bar is Radio\'s bar colour and its labels are Radio text colours', () => {
    const v = (p: string) => (tokens as unknown as Record<string, { value: string }>)[p].value;
    expect(lookup('tab-bar.bg')).toBe(v('color.radio.bar'));
    // A light edge, so it shows where the bar meets the dark Radio and Scenes pages (#126 R1).
    expect(lookup('tab-bar.border')).toBe(v('color.radio.text-muted'));
    expect(lookup('tab-bar.item')).toBe(v('color.radio.text-muted'));
    expect(lookup('tab-bar.item-active')).toBe(v('color.radio.text-primary'));
  });
});

// The JSON is a verbatim copy from kazispace-ui. If it is edited by hand (or
// re-copied without updating README.md), this hash no longer matches.
const SOURCE_SHA256 = 'eafc3e31af1be3b6fa2e6c56483bd762d3cc6999e6f3dfc148b40b4230b16b10';

describe('design tokens copy', () => {
  it('is the verbatim kazispace-ui file recorded in README.md', () => {
    const file = readFileSync(path.resolve(__dirname, 'tokens.resolved.json'));
    expect(createHash('sha256').update(file).digest('hex')).toBe(SOURCE_SHA256);
  });
});
