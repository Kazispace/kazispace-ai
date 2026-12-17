/**
 * KAZI-1695 — Exam's Form tab is labelled 「等级速炼」 / "Level Sprint" (kazispace-ui Exam 0.17, D66), and the third
 * tab 「能力护照」 / "Ability passport" (D67). The person directing the session, 2026-12-17: 「5. 微练习 — 改名字 —》
 * Level Sprint + 等级速炼」, renamed everywhere. The same keys are the fixed header titles (D47).
 * ❌ Former (KAZI-1589, Exam 0.12–0.16): 「微练习」 / "Micro practice" (Микропрактика, Микрожаттығу, Mikromashq).
 */
import { describe, expect, it } from 'vitest';

import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';

type Mode = { exam: { mode: { form: string; passport: string } } };
const EXPECTED: Record<string, [Mode, string, string]> = {
  zh: [zh, '等级速炼', '能力护照'],
  en: [en, 'Level Sprint', 'Ability passport'],
  ru: [ru, 'Level Sprint', ru.exam.mode.passport],
  kk: [kk, 'Level Sprint', kk.exam.mode.passport],
  uz: [uz, 'Level Sprint', uz.exam.mode.passport],
};

describe('exam.mode.form and exam.mode.passport', () => {
  it.each(Object.keys(EXPECTED))('%s matches kazispace-ui', (loc) => {
    const [file, form, passport] = EXPECTED[loc];
    expect(file.exam.mode.form).toBe(form);
    expect(file.exam.mode.passport).toBe(passport);
    expect(passport).toBeTruthy();
  });

  it.each(Object.keys(EXPECTED))('%s has no old name left anywhere ("Everywhere")', (loc) => {
    const text = JSON.stringify(EXPECTED[loc][0]);
    for (const old of ['微练习', 'icro practice', 'икропрактик', 'икрожаттығу', 'ikromashq']) {
      expect(text).not.toContain(old);
    }
  });
});
