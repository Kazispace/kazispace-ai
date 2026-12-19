/**
 * @vitest-environment jsdom
 *
 * KAZIOP-53 review: `NETWORK_ERROR` covers two cases. Either fetch() failed on both of a read's tries,
 * or a response came but its body failed (bad JSON, or a time-out mid-body) after one try.
 * `retried` tells them apart, so the Form home page's own retry runs only when the transport did not retry.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

vi.mock('@/lib/region/client', () => ({
  RegionAccountFetchError: class RegionAccountFetchError extends Error {
    code = 'REGION_ACCOUNT_FETCH_ERROR';
  },
  regionAwareApiClient: { fetch: (...args: unknown[]) => fetchMock(...args) },
}));

import { apiRequest } from '@/lib/api-client';

afterEach(() => {
  fetchMock.mockReset();
  vi.useRealTimers();
});

describe('apiRequest `retried`', () => {
  it('a read whose fetch() fails twice is NETWORK_ERROR with retried: true', async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const pending = apiRequest('/api/v1/me');
    await vi.runAllTimersAsync();
    const res = await pending;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res).toMatchObject({ success: false, errorCode: 'NETWORK_ERROR', retried: true });
  });

  it('a 200 whose body does not parse was fetched once: NETWORK_ERROR without retried', async () => {
    fetchMock.mockResolvedValue(new Response('{"english_exams": [', { status: 200 }));
    const res = await apiRequest('/api/v1/me');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.errorCode).toBe('NETWORK_ERROR');
    expect(res.retried).toBeUndefined();
  });

  it('a write is never retried, so its network error has no retried', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const res = await apiRequest('/api/v1/whatever', { method: 'POST', body: '{}' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.errorCode).toBe('NETWORK_ERROR');
    expect(res.retried).toBeUndefined();
  });
});
