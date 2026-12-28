/**
 * @vitest-environment jsdom
 *
 * KAZI-1816 (kazispace-ui Homepage 0.11.1, Me 0.9 "WeChat Mini Program code"): the WeChat Mini Program code is on
 * www.kazispace.cn only — the homepage's Where to use it card (signed out) and Me's row 13a dialog (signed in).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { factFor } from '@/lib/homepage-site';

const site = vi.hoisted(() => ({ china: true as boolean | null }));
vi.mock('@/lib/china-site', () => ({ useChinaSite: () => site.china }));
vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => {
    const t = (key: string) => (ns ? `${ns}.${key}` : key);
    t.has = () => true;
    return t;
  },
}));

import { WECHAT_MINI_PROGRAM_CODE, WechatMiniRow } from './wechat-mini-row';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('KAZI-1816 homepage fact', () => {
  it('the China site shows the WeChat code in production; the file is in public/', () => {
    expect(factFor('cn', 'miniProgramQr', true)).toBe('/home/wechat-miniprogram-code.png');
    expect(WECHAT_MINI_PROGRAM_CODE).toBe('/home/wechat-miniprogram-code.png');
    expect(existsSync(join(process.cwd(), 'public', 'home', 'wechat-miniprogram-code.png'))).toBe(true);
  });

  it('the international site (Telegram) still has no code in production', () => {
    expect(factFor('intl', 'miniProgramQr', true)).toBeNull();
  });
});

describe('KAZI-1816 Me row 13a', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    site.china = true;
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    document.body.innerHTML = '';
  });
  const render = (authenticated: boolean) => act(() => root.render(<WechatMiniRow authenticated={authenticated} />));
  const row = () => host.querySelector<HTMLButtonElement>('[data-testid="me-wechat-mini-row"]');
  const dialog = () => document.querySelector<HTMLElement>('[data-testid="me-wechat-mini-dialog"]');

  it('on the China site a tap opens the dialog with the code, the scan line and the search line', () => {
    render(true);
    expect(row()?.textContent).toContain('mine.wechatMini.row');
    expect(dialog()).toBeNull();
    act(() => row()!.click());
    const d = dialog()!;
    expect(d.getAttribute('role')).toBe('dialog');
    expect(d.getAttribute('aria-modal')).toBe('true');
    const img = d.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/home/wechat-miniprogram-code.png');
    expect(img.getAttribute('alt')).toBe('mine.wechatMini.title');
    expect(img.getAttribute('width')).toBe('200');
    expect(d.textContent).toContain('mine.wechatMini.title');
    expect(d.textContent).toContain('mine.wechatMini.scan');
    expect(d.textContent).toContain('mine.wechatMini.search');
  });

  it('the close button, Escape and the backdrop close it', () => {
    render(true);
    act(() => row()!.click());
    const close = Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent === 'common.close')!;
    act(() => close.click());
    expect(dialog()).toBeNull();
    act(() => row()!.click());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(dialog()).toBeNull();
    // A click outside (the dimmed backdrop, a tabIndex -1 button) closes it too (ai#439 review, P3).
    act(() => row()!.click());
    const backdrop = document.querySelector<HTMLButtonElement>('[role="presentation"] > button[tabindex="-1"]')!;
    expect(backdrop.getAttribute('aria-label')).toBe('common.close');
    act(() => backdrop.click());
    expect(dialog()).toBeNull();
  });

  it('not shown on the international site, before the site is known, or signed out', () => {
    site.china = false;
    render(true);
    expect(row()).toBeNull();
    site.china = null;
    render(true);
    expect(row()).toBeNull();
    site.china = true;
    render(false);
    expect(row()).toBeNull();
  });
});

describe('KAZI-1816 homepage Web card address (Homepage 0.11.1, row 6)', () => {
  it("each site's own address and QR code; the files are in public/", async () => {
    const { webAddressFor } = await import('@/lib/homepage-site');
    expect(webAddressFor('cn')).toEqual({ url: 'https://www.kazispace.cn', label: 'www.kazispace.cn', qr: '/home/site-qr-cn.png' });
    expect(webAddressFor('intl')).toEqual({ url: 'https://kazispace.ai', label: 'kazispace.ai', qr: '/home/site-qr-intl.png' });
    for (const f of ['site-qr-cn.png', 'site-qr-intl.png']) {
      expect(existsSync(join(process.cwd(), 'public', 'home', f))).toBe(true);
    }
  });
});
