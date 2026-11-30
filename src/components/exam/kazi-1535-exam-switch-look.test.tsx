/**
 * @vitest-environment jsdom
 *
 * KAZI-1535 (Owen 2026-11-30, kazispace-ui Exam 0.11, D51): the Chat / Form switch row takes
 * Radio's dark blue-purple look (`radio.*` tokens, D48). Only the switch row: the selected tab
 * is Radio's accent gradient with white text, the other is Radio's secondary text, and no
 * colour from the app's light look is left on it.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));

import { ExamModeSwitch } from '@/components/exam/exam-mode-switch';

let root: Root;
let host: HTMLDivElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<ExamModeSwitch mode="chat" onChange={() => {}} panelId={(m) => `p-${m}`} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const LIGHT = /bg-white|bg-gray-|workspace-|primary\//;

describe('Exam switch look (D51)', () => {
  it('the row is the Radio page gradient, the track a Radio card', () => {
    expect(q('exam-mode-switch-row').className).toContain('from-radio-bg-top');
    expect(q('exam-mode-switch-row').className).toContain('to-radio-bg-bottom');
    // Leading edge to trailing edge (Exam 0.11): left to right, right to left in an RTL locale.
    expect(q('exam-mode-switch-row').className).toContain('bg-gradient-to-r');
    expect(q('exam-mode-switch-row').className).toContain('rtl:bg-gradient-to-l');
    expect(q('exam-mode-switch').className).toContain('bg-radio-surface');
  });

  it('the selected tab is the Radio accent, the other Radio secondary text', () => {
    const chat = q('exam-mode-chat').className;
    const form = q('exam-mode-form').className;
    expect(chat).toContain('from-radio-accent-start');
    expect(chat).toContain('text-radio-on-accent');
    expect(chat).toContain('font-semibold');
    expect(form).toContain('text-radio-secondary');
    expect(form).not.toContain('from-radio-accent-start');
    for (const c of [chat, form]) expect(c).toContain('ring-radio-ring');
  });

  it('nothing from the light look is left on the switch', () => {
    for (const id of ['exam-mode-switch-row', 'exam-mode-switch', 'exam-mode-chat', 'exam-mode-form']) {
      expect(q(id).className).not.toMatch(LIGHT);
    }
  });
});
