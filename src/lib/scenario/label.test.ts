import { describe, expect, it } from 'vitest';

import { labelSep } from '@/lib/scenario/label';

describe('labelSep (KAZI-1537)', () => {
  it('is full width after Chinese and ": " otherwise', () => {
    expect(labelSep('zh')).toBe('：');
    expect(labelSep('zh-CN')).toBe('：');
    expect(labelSep('en')).toBe(': ');
    expect(labelSep('ru')).toBe(': ');
  });
});
