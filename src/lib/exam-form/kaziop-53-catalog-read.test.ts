/**
 * KAZIOP-53 — Form mode's exam list read tells a failed read from "no list" (kazispace-ui Exam "States").
 * A transient `GET /api/v1/me` failure used to come back as `null`, the same as an older server with no
 * `english_exams`, so the home page showed "Tell the tutor which exam…" for good and never read again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ apiRequest: (...a: unknown[]) => apiRequest(...a) }));

import { getExamCatalog, loadExamCatalog, readExamCatalog } from './api';

const ok = (data: Record<string, unknown>) => ({ success: true, data });
const httpError = (status: number) => ({ success: false, error: `HTTP ${status}`, status });
const networkError = { success: false, error: 'Network error', errorCode: 'NETWORK_ERROR', retried: true };
// A response came but its body failed (bad JSON, or a time-out mid-body): one fetch(), not retried (review of #385).
const bodyError = { success: false, error: 'Network error', errorCode: 'NETWORK_ERROR' };

beforeEach(() => {
  apiRequest.mockReset();
});

describe('readExamCatalog', () => {
  it('a list', async () => {
    apiRequest.mockResolvedValueOnce(ok({ english_exams: ['fce', '', 3], english_exam_problem_types: { fce: ['grammar'] } }));
    const read = await readExamCatalog();
    expect(apiRequest).toHaveBeenCalledWith('/api/v1/me');
    expect(read).toEqual({ kind: 'list', catalog: { exams: ['fce'], types: { fce: ['grammar'] }, targetExam: null } });
  });

  it('no `english_exams` (an older server) is "none", not a failure', async () => {
    apiRequest.mockResolvedValueOnce(ok({ name: 'x' }));
    expect(await readExamCatalog()).toEqual({ kind: 'none' });
  });

  it('an HTTP error is a failure the transport did not retry', async () => {
    apiRequest.mockResolvedValueOnce(httpError(503));
    expect(await readExamCatalog()).toEqual({ kind: 'failed', transportRetried: false, status: 503 });
  });

  it('a network error or time-out is a failure the transport already retried', async () => {
    apiRequest.mockResolvedValueOnce(networkError);
    expect(await readExamCatalog()).toEqual({ kind: 'failed', transportRetried: true, status: undefined });
  });

  it('a body that failed after one fetch() is a failure the transport did not retry', async () => {
    apiRequest.mockResolvedValueOnce(bodyError);
    expect(await readExamCatalog()).toEqual({ kind: 'failed', transportRetried: false, status: undefined });
  });
});

describe('loadExamCatalog: one automatic retry', () => {
  it('an HTTP error is read once more; the second read wins', async () => {
    apiRequest.mockResolvedValueOnce(httpError(502)).mockResolvedValueOnce(ok({ english_exams: ['fce'] }));
    const read = await loadExamCatalog({ retryDelayMs: 0 });
    expect(apiRequest).toHaveBeenCalledTimes(2);
    expect(read.kind).toBe('list');
  });

  it('still failing after the retry ⇒ failed (the page shows its load error)', async () => {
    apiRequest.mockResolvedValue(httpError(500));
    expect((await loadExamCatalog({ retryDelayMs: 0 })).kind).toBe('failed');
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it('waits before the retry', async () => {
    vi.useFakeTimers();
    try {
      apiRequest.mockResolvedValueOnce(httpError(500)).mockResolvedValueOnce(ok({ english_exams: [] }));
      const pending = loadExamCatalog();
      await vi.advanceTimersByTimeAsync(999);
      expect(apiRequest).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({ kind: 'list', catalog: { exams: [], types: null, targetExam: null } });
      expect(apiRequest).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a body that failed after one fetch() is read once more', async () => {
    apiRequest.mockResolvedValueOnce(bodyError).mockResolvedValueOnce(ok({ english_exams: ['fce'] }));
    const read = await loadExamCatalog({ retryDelayMs: 0 });
    expect(apiRequest).toHaveBeenCalledTimes(2);
    expect(read.kind).toBe('list');
  });

  it('a network error or time-out is not read a third time (the transport already retried it)', async () => {
    apiRequest.mockResolvedValue(networkError);
    expect((await loadExamCatalog({ retryDelayMs: 0 })).kind).toBe('failed');
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  it('an expired session (401) is not retried', async () => {
    apiRequest.mockResolvedValue(httpError(401));
    expect((await loadExamCatalog({ retryDelayMs: 0 })).kind).toBe('failed');
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  it('a successful read is not repeated, list or none', async () => {
    apiRequest.mockResolvedValueOnce(ok({}));
    expect(await loadExamCatalog({ retryDelayMs: 0 })).toEqual({ kind: 'none' });
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });
});

describe('getExamCatalog (callers that treat both alike)', () => {
  it('null for a failure and for no list; the catalog for a list', async () => {
    apiRequest.mockResolvedValueOnce(httpError(500)).mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ english_exams: ['ielts'] }));
    expect(await getExamCatalog()).toBeNull();
    expect(await getExamCatalog()).toBeNull();
    expect(await getExamCatalog()).toEqual({ exams: ['ielts'], types: null, targetExam: null });
    expect(apiRequest).toHaveBeenCalledTimes(3);
  });
});
