import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_ERRORS, SERVER_ERRORS } from '@/lib/contracts/errors';
import { ApiError, api } from './api';

describe('lib/client/api', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns parsed JSON on 2xx and omits Content-Type when there is no body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await api.get<{ ok: boolean }>('/api/health');
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith('/api/health', {
      method: 'GET',
      credentials: 'same-origin',
      headers: {},
    });
  });

  it('sends Content-Type application/json and serialized body when body is provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ exists: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await api.post<{ exists: boolean }>('/api/auth/check-phone', {
      phone: '0501234567',
    });
    expect(result).toEqual({ exists: true });
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/check-phone', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '0501234567' }),
    });
  });

  it('throws ApiError with code, message, and details on standard error envelope', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'סיסמה שגויה. נותרו 3 ניסיונות לפני נעילת החשבון',
            details: { remainingAttempts: 3 },
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(api.post('/api/auth/login', { phone: '0501234567', password: 'bad' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'סיסמה שגויה. נותרו 3 ניסיונות לפני נעילת החשבון',
      details: { remainingAttempts: 3 },
    });
  });

  it('maps 429 with HTML body to RATE_LIMITED ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<html><body>Too Many Requests</body></html>', {
        status: 429,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(api.get('/api/kiosk/status')).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      message: SERVER_ERRORS.RATE_LIMITED.message,
    });
  });

  it('maps 500 with non-JSON body to INTERNAL ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('Internal Server Error', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(api.get('/api/kiosk/status')).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL',
      message: SERVER_ERRORS.INTERNAL.message,
    });
  });

  it('maps network failure to NETWORK_ERROR ApiError', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await api.get('/api/kiosk/status');
      expect.unreachable('Expected ApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(0);
      expect(apiErr.code).toBe('NETWORK_ERROR');
      expect(apiErr.message).toBe(CLIENT_ERRORS.NETWORK_ERROR);
    }
  });
});
