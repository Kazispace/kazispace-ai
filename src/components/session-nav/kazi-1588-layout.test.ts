/**
 * KAZI-1588 — desktop web layout (kazispace-ui D60, Navigation 3.2.3).
 *
 * | describe | guards | what breaks without it |
 * | --- | --- | --- |
 * | the content width | `max-w-content` is kazispace-ui `size.content` (960px); no centred page column uses the former 512 / 672 / 768px widths | pages drift back to three widths |
 * | the space list | shown only on Exam's top-level screen in Chat mode; hidden on Form mode, Radio, Scenes, Messages, Me, Studio | the list stays open beside every destination |
 */
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import tokens from '@/design-tokens/tokens.resolved.json';
import { isTopLevelScreen, resolveTopLevelDestination } from '@/lib/top-level-nav';

import { spaceListShown } from './session-nav-shell';

const ROOT = join(__dirname, '..', '..', '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [p] : [];
  });
}

describe('the content width', () => {
  it('max-w-content is size.content, 960px', () => {
    const config = readFileSync(join(ROOT, 'tailwind.config.ts'), 'utf8');
    expect(config).toMatch(/maxWidth:\s*{\s*content:\s*t\('size\.content'\)/);
    expect(tokens['size.content'].value).toBe('960px');
  });

  it('no centred page column uses the former widths', () => {
    const offenders: string[] = [];
    for (const f of files(join(ROOT, 'src'))) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/\bmx-auto\b/.test(line) && /(?<![\w:-])max-w-(lg|2xl|3xl)(?![\w-])/.test(line)) {
            offenders.push(`${f.slice(ROOT.length + 1)}:${i + 1}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  it('the pages Owen circled use it', () => {
    for (const rel of [
      'src/app/[locale]/(workspace)/mine/page.tsx',
      'src/components/scenes/scene-list.tsx',
      'src/components/exam/exam-form-panel.tsx',
      'src/components/radio/radio-home.tsx',
      'src/components/spaces/space-chat-pane.tsx',
    ]) {
      expect(readFileSync(join(ROOT, rel), 'utf8'), rel).toContain('max-w-content');
    }
  });
});

describe('the space list', () => {
  const here = (path: string, mode: 'chat' | 'form' = 'chat') => {
    const top = resolveTopLevelDestination(path, 'en') === 'exam' && isTopLevelScreen(path, 'en');
    return spaceListShown(top, top ? mode : null);
  };

  it.each(['/en/chat', '/en/spaces/sp_123'])("shows beside Exam's Chat mode: %s", (path) => {
    expect(here(path)).toBe(true);
  });

  it("hides in Exam's Form mode", () => {
    expect(here('/en/chat', 'form')).toBe(false);
  });

  it.each(['/en/radio', '/en/scenes', '/en/messages', '/en/mine', '/en/clinic/hub'])('hides on %s', (path) => {
    expect(here(path)).toBe(false);
  });
});
