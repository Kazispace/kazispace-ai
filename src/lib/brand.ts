import { BRAND, CHINESE_BRAND } from '@/lib/homepage-site';

/**
 * Strings that keep KaziSpace (kazispace-ui D86): the one that names the WeChat Mini Program, which a user looks for
 * under that name, and the China site's own, which already say 卡兹空间 and may give KaziSpace as its second name.
 */
const KEEPS_BRAND = /^(checkout\.useMiniProgram$|home\.china\.)/;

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
      if (typeof value === 'string') return [key, KEEPS_BRAND.test(path) ? value : chineseBrandText(value)];
      return [key, value && typeof value === 'object' ? chineseBrandMessages(value, `${path}.`) : value];
    })
  ) as T;
}
