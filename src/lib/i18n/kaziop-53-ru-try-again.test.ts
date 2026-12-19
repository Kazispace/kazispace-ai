import { describe, expect, it } from 'vitest';
import en from './en.json';
import ru from './ru.json';
import zh from './zh.json';

// KAZIOP-53: the exam list load-error bar shows `exam.form.loadFailed` and a `common.tryAgain` button.
// Russian had no `common.tryAgain`, so the button fell back to English "Try again" next to a Russian sentence.
describe('KAZIOP-53 load-error bar is in the UI language', () => {
  const pick = (m: Record<string, unknown>, path: string) =>
    path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], m);

  it.each(['common.tryAgain', 'exam.form.loadFailed'])('%s exists in en, zh and ru', (key) => {
    for (const m of [en, zh, ru]) expect(typeof pick(m, key)).toBe('string');
  });

  it('the Russian Try again button is Russian', () => {
    expect(pick(ru, 'common.tryAgain')).toBe('Попробовать снова');
    expect(pick(ru, 'common.tryAgain')).toMatch(/[А-Яа-я]/);
  });
});
