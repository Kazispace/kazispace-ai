import { describe, expect, it } from 'vitest';
import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';

// KAZI-1797, kazispace-ui Exam 0.28: Exam's Chat tab is labelled 「随心问」 / "Ask Anything". Russian,
// Kazakh and Uzbek hold the English text until they are translated. Only the label changes.
describe("Exam's Chat tab label (KAZI-1797)", () => {
  it('is 随心问 in Chinese and Ask Anything in the other locales', () => {
    expect(zh.exam.mode.chat).toBe('随心问');
    for (const locale of [en, ru, kk, uz]) expect(locale.exam.mode.chat).toBe('Ask Anything');
  });
});
