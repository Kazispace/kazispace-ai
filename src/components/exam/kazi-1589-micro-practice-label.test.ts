/**
 * KAZI-1589 — Exam's Form tab is labelled 「微练习」 / "Micro practice" (kazispace-ui Exam 0.12).
 * Owen, 2026-12-03: 「表单 Tab的名字展示改成 "微练习"」. The same key is Form mode's fixed header title (D47).
 */
import { describe, expect, it } from 'vitest';

import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';

const EXPECTED: Record<string, [{ exam: { mode: { form: string } } }, string]> = {
  zh: [zh, '微练习'],
  en: [en, 'Micro practice'],
  ru: [ru, 'Микропрактика'],
  kk: [kk, 'Микрожаттығу'],
  uz: [uz, 'Mikromashq'],
};

describe('exam.mode.form', () => {
  it.each(Object.keys(EXPECTED))('%s matches kazispace-ui', (loc) => {
    const [file, want] = EXPECTED[loc];
    expect(file.exam.mode.form).toBe(want);
  });
});
