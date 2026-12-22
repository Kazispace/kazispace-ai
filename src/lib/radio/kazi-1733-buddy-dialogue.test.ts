/**
 * @vitest-environment jsdom
 *
 * KAZI-1733 (kazispace-ui D71; live-room.md, "Name on the China site"): on the China site Live Room is Buddy
 * Dialogue. Its screens read `buddy.*` and call the backend's Buddy Dialogue twin, `/api/v1/buddy/*`, where the
 * AI speaks as an AI buddy and not as a host; the international site keeps `radio.live.*` and `/api/v1/radio/live`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ apiRequest }));

import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import { PREVIEW_SITE_KEY } from '@/lib/china-site';
import { getLiveHome, liveSectionAccessOf, sendLiveEnd, startLiveSession } from '@/lib/radio/live-api';
import { liveCopyNamespace } from '@/lib/radio/live-copy';

function site(s: 'cn' | 'intl') {
  window.sessionStorage.setItem(PREVIEW_SITE_KEY, s);
}

beforeEach(() => apiRequest.mockReset());
afterEach(() => window.sessionStorage.clear());

const buddyHome = {
  buddies: [{ key: 'mia', name: 'Mia' }],
  topics: [{ id: 't1', title_zh: '周末', question_en: 'Weekend?', buddies: ['mia'] }],
  sessions_left_today: 2,
  availability: { asr: true, tts: true, llm: true, aigc_label: true },
  disclaimer_acked: true,
  limits: {},
};

describe('which API the Live Room screens call', () => {
  it('the China site: /api/v1/buddy, with the radio names put back on the answer', async () => {
    site('cn');
    apiRequest.mockResolvedValueOnce({ success: true, status: 200, data: buddyHome });
    const res = await getLiveHome();
    expect(apiRequest).toHaveBeenCalledWith('/api/v1/buddy/home', undefined);
    expect(res.data?.hosts).toEqual([{ key: 'mia', name: 'Mia' }]);
    expect(res.data?.topics[0].hosts).toEqual(['mia']);
    expect(JSON.stringify(res.data)).not.toContain('buddies');
  });

  it('the China site: a session starts with `buddy`, and its answer is read as `host`', async () => {
    site('cn');
    apiRequest.mockResolvedValueOnce({ success: true, status: 200, data: { session_id: 's1', buddy: 'mia', topic_id: 't1' } });
    const res = await startLiveSession({ request_id: 'r1', host: 'mia', topic_id: 't1' });
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/v1/buddy/sessions');
    expect(JSON.parse(init.body)).toEqual({ request_id: 'r1', buddy: 'mia', topic_id: 't1' });
    expect(res.data).toEqual({ session_id: 's1', host: 'mia', topic_id: 't1' });
  });

  it("the China site: Buddy Dialogue's codes are read as the radio's, so the same rules follow", async () => {
    site('cn');
    apiRequest.mockResolvedValueOnce({ success: false, status: 403, errorCode: 'buddy_not_in_audience' });
    const res = await getLiveHome();
    expect(res.errorCode).toBe('radio_not_in_audience');
    expect(liveSectionAccessOf(res)).toBe('hidden');
  });

  it('the China site: every session path is under /api/v1/buddy', async () => {
    site('cn');
    apiRequest.mockResolvedValue({ success: true, status: 204 });
    sendLiveEnd('s 1');
    await Promise.resolve();
    expect(apiRequest.mock.calls[0][0]).toBe('/api/v1/buddy/sessions/s%201/end');
  });

  it('the international site: /api/v1/radio/live, as it was', async () => {
    site('intl');
    apiRequest.mockResolvedValueOnce({ success: true, status: 200, data: { ...buddyHome, buddies: undefined, hosts: [] } });
    await getLiveHome();
    apiRequest.mockResolvedValueOnce({ success: true, status: 200, data: { session_id: 's1', host: 'mia' } });
    await startLiveSession({ request_id: 'r1', host: 'mia', topic_id: 't1' });
    expect(apiRequest.mock.calls[0][0]).toBe('/api/v1/radio/live/home');
    expect(apiRequest.mock.calls[1][0]).toBe('/api/v1/radio/live/sessions');
    expect(JSON.parse(apiRequest.mock.calls[1][1].body)).toEqual({ request_id: 'r1', host: 'mia', topic_id: 't1' });
  });
});

describe("Live Room's copy", () => {
  it('`buddy` on the China site and while the site is not known; `radio.live` on the international site', () => {
    expect(liveCopyNamespace(true)).toBe('buddy');
    expect(liveCopyNamespace(null)).toBe('buddy');
    expect(liveCopyNamespace(false)).toBe('radio.live');
  });

  const flat = (o: unknown, p = ''): Record<string, string> =>
    Object.entries(o as Record<string, unknown>).reduce<Record<string, string>>((acc, [k, v]) => {
      if (v && typeof v === 'object') Object.assign(acc, flat(v, `${p}${k}.`));
      else acc[`${p}${k}`] = String(v);
      return acc;
    }, {});

  it.each([
    ['en', en],
    ['zh', zh],
  ])('%s: `buddy` has every key `radio.live` has, and none of the words D71 (2) keeps off the China site', (_, messages) => {
    const m = messages as unknown as { buddy: unknown; radio: { live: unknown } };
    const buddy = flat(m.buddy);
    expect(Object.keys(buddy).sort()).toEqual(Object.keys(flat(m.radio.live)).sort());
    for (const [key, value] of Object.entries(buddy)) {
      expect(value, `buddy.${key}`).not.toMatch(/电台|主播|节目|收听|广播|新闻|\bradio\b|\bhosts?\b|\bnews\b|\bbroadcast\b/i);
    }
  });
});
