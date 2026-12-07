/**
 * KAZI-1584 (kazispace-ui D64, Studio 0.7): the panel beside the chat is gone, and the Studio page's copy is
 * kazispace-ui `studio.subtitle` and `studio.objects.*`.
 *
 * | describe | guards | what breaks without it |
 * | --- | --- | --- |
 * | the locale files | no `cv` namespace in any locale; the six new keys in all five, English as the spec | a retired key comes back, or a locale shows a raw key |
 * | the source | no component reads a `cv.*` namespace | a reader of a key that no longer exists, shown as the raw key |
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';

const LOCALES = { en, ru, kk, uz, zh } as Record<string, Record<string, unknown>>;
const SRC = path.resolve(__dirname, '../..');

function at(obj: unknown, keys: string[]): unknown {
  return keys.reduce<unknown>(
    (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
    obj
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe('the locale files', () => {
  it.each(Object.keys(LOCALES))('%s has no cv namespace', (loc) => {
    expect(LOCALES[loc].cv, loc).toBeUndefined();
  });

  it.each(Object.keys(LOCALES))('%s has studio.subtitle and every studio.objects key, non-empty', (loc) => {
    for (const keys of [
      ['subtitle'],
      ['objects', 'english'],
      ['objects', 'older'],
      ['objects', 'pastBadge'],
      ['objects', 'generationFailed'],
      ['objects', 'signInRequired']
    ]) {
      const v = at(LOCALES[loc], ['studio', ...keys]);
      expect(typeof v === 'string' && v.length > 0, `${loc}: studio.${keys.join('.')}`).toBe(true);
    }
  });

  it('English matches kazispace-ui Studio 0.7', () => {
    expect(at(en, ['studio', 'subtitle'])).toBe('What you made in chat, ready to work on');
    expect(at(en, ['studio', 'objects'])).toEqual({
      english: 'English',
      older: 'Older ({count})',
      pastBadge: 'Past',
      generationFailed: 'Generation failed',
      signInRequired: "Sign in to see what you've made."
    });
  });
});

describe('the source', () => {
  it('no component reads a cv.* namespace', () => {
    const readers = sourceFiles(SRC).filter((file) =>
      /useTranslations\(\s*['"]cv[.'"]|getTranslations\(\s*['"]cv[.'"]/.test(readFileSync(file, 'utf8'))
    );
    expect(readers.map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
