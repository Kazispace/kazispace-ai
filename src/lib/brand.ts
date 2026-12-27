import { BRAND, CHINESE_BRAND } from '@/lib/homepage-site';

/**
 * Strings that name the WeChat Mini Program, which keeps the name KaziSpace: a user looks for it under that name
 * (kazispace-ui D86).
 */
const MINI_PROGRAM_KEYS = new Set(['checkout.useMiniProgram']);

/** The Chinese name in a Chinese sentence, without the spaces a Latin name has around it. */
export function chineseBrandText(text: string): string {
  return text
    .replace(/([\u4e00-\u9fff]) KaziSpace/g, '$1KaziSpace')
    .replace(/KaziSpace ([\u4e00-\u9fff])/g, 'KaziSpace$1')
    .split(BRAND)
    .join(CHINESE_BRAND);
}

/**
 * The Chinese messages as the China site shows them. The strings themselves stay "KaziSpace": they are shared with
 * kazispace.ai in Chinese and with the Mini Program, which do not change (kazispace-ui D86).
 */
export function chineseBrandMessages<T extends object>(messages: T, prefix = ''): T {
  return Object.fromEntries(
    Object.entries(messages).map(([key, value]) => {
      const path = prefix + key;
      if (typeof value === 'string') return [key, MINI_PROGRAM_KEYS.has(path) ? value : chineseBrandText(value)];
      return [key, value && typeof value === 'object' ? chineseBrandMessages(value, `${path}.`) : value];
    })
  ) as T;
}
