/**
 * The colon between a label and what follows it (KAZI-1537): full width after Chinese, `: ` otherwise.
 * Scenes copy comes as a label key and an English value side by side, so the separator follows the interface.
 */
export function labelSep(locale: string): string {
  return locale.toLowerCase().startsWith('zh') ? '：' : ': ';
}
