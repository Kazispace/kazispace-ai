import { describe, expect, it } from 'vitest';
import {
  REDIRECT_ORDER_KEY,
  forgetRedirectOrder,
  methodNameKeys,
  offeredMethods,
  recalledRedirectOrder,
  redirectUrlOf,
  rememberRedirectOrder,
  type ProviderOut,
} from './checkout';

/** KAZI-1756 — Alipay on Web desktop (kazispace-ui plans-and-checkout, "The redirect screen"). */

const providers: ProviderOut[] = [
  { provider_id: 'wechat_pay', currency: 'CNY', kind: 'native_qr' },
  { provider_id: 'alipay', currency: 'CNY', kind: 'redirect' },
  { provider_id: 'wechat_jsapi', currency: 'CNY', kind: 'jsapi' },
];

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('KAZI-1756 Alipay redirect', () => {
  it('a desktop browser is offered both China methods, in the server order; a phone neither', () => {
    expect(offeredMethods(providers, 'desktop').map((p) => p.provider_id)).toEqual(['wechat_pay', 'alipay']);
    expect(offeredMethods(providers, 'mobile')).toEqual([]);
    expect(offeredMethods(providers, 'wechat')).toEqual([]);
  });

  it('names a method by provider first (method.alipay), then by kind', () => {
    expect(methodNameKeys(providers[1])).toEqual(['method.alipay', 'method.redirect']);
    expect(methodNameKeys(providers[0])).toEqual(['method.wechat_pay', 'method.native_qr']);
  });

  it('takes the address only from a redirect order, as sent, and only an https one', () => {
    const url = 'https://openapi.alipay.com/gateway.do?charset=utf-8&sign=abc';
    expect(redirectUrlOf({ payment_instructions: { kind: 'redirect', redirect_url: url } })).toBe(url);
    expect(redirectUrlOf({ payment_instructions: { kind: 'native_qr', code_url: 'weixin://x', redirect_url: url } })).toBeNull();
    expect(redirectUrlOf({ payment_instructions: { kind: 'redirect', redirect_url: null } })).toBeNull();
    expect(redirectUrlOf({ payment_instructions: { kind: 'redirect', redirect_url: 'javascript:alert(1)' } })).toBeNull();
    expect(redirectUrlOf({ payment_instructions: { kind: 'redirect', redirect_url: 'http://example.com' } })).toBeNull();
    expect(redirectUrlOf({ payment_instructions: null })).toBeNull();
    expect(redirectUrlOf(null)).toBeNull();
  });

  it('remembers the order id for the tab (session storage), never guesses one back', () => {
    const s = memoryStorage();
    expect(recalledRedirectOrder(s)).toBeNull();
    rememberRedirectOrder(s, 'ord_7');
    expect(s.m.get(REDIRECT_ORDER_KEY)).toBe('ord_7');
    expect(recalledRedirectOrder(s)).toBe('ord_7');
    s.m.set(REDIRECT_ORDER_KEY, '  ');
    expect(recalledRedirectOrder(s)).toBeNull();
    expect(recalledRedirectOrder(null)).toBeNull();
  });

  it('forgets only the order it is told about: a newer one remembered meanwhile stays', () => {
    const s = memoryStorage();
    rememberRedirectOrder(s, 'ord_new');
    forgetRedirectOrder(s, 'ord_old');
    expect(recalledRedirectOrder(s)).toBe('ord_new');
    forgetRedirectOrder(s, 'ord_new');
    expect(recalledRedirectOrder(s)).toBeNull();
  });

  it('storage that refuses is not an error: the return page then says it cannot tell which order', () => {
    const refusing = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => rememberRedirectOrder(refusing, 'ord_1')).not.toThrow();
    expect(recalledRedirectOrder(refusing)).toBeNull();
  });
});
