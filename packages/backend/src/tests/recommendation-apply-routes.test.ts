import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';
import { AppError } from '../middleware/error.middleware';

const { mockApply, mockListRevisions, mockVerifyAccessToken } = vi.hoisted(() => ({
  mockApply: vi.fn(),
  mockListRevisions: vi.fn(),
  mockVerifyAccessToken: vi.fn(),
}));

vi.mock('../services/recommendation-apply.service', () => ({
  RecommendationApplyService: {
    apply: mockApply,
    listRevisions: mockListRevisions,
  },
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => {
    port = (server.address() as AddressInfo).port;
    resolve();
  }));
});

afterAll(() => server?.close());

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`http://localhost:${port}${path}`, init);
  return {
    status: response.status,
    headers: response.headers,
    body: await response.json(),
  };
}

const planId = '550e8400-e29b-41d4-a716-446655440000';
const authHeaders = {
  Authorization: 'Bearer valid-test-token',
  'Content-Type': 'application/json',
};
const validBody = {
  expectedScheduleVersion: 3,
  previewFingerprint: 'a'.repeat(64),
  asOfDate: '2026-11-06',
};

function apply(body: unknown = validBody, idempotencyKey: string | null = 'apply-1') {
  const headers: Record<string, string> = { ...authHeaders };
  if (idempotencyKey !== null) headers['Idempotency-Key'] = idempotencyKey;
  return api(`/api/plans/${planId}/recommendation/apply`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

describe('recommendation apply and revision routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com', isAdmin: false });
  });

  it('applies with a strict body and required idempotency header', async () => {
    const revision = { id: 'revision-1', planId, toScheduleVersion: 4 };
    mockApply.mockResolvedValueOnce(revision);

    const response = await apply();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toEqual({ data: revision, error: null });
    expect(mockApply).toHaveBeenCalledWith(planId, 'user-1', validBody, 'apply-1');
  });

  it.each([null, '', '   ', 'x'.repeat(201)])(
    'rejects missing or invalid Idempotency-Key %s before calling the service',
    async (key) => {
      const response = await apply(validBody, key);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
      expect(mockApply).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['unknown field', { ...validBody, futureWorkoutDiff: [] }],
    ['zero version', { ...validBody, expectedScheduleVersion: 0 }],
    ['fractional version', { ...validBody, expectedScheduleVersion: 1.5 }],
    ['short fingerprint', { ...validBody, previewFingerprint: 'a'.repeat(63) }],
    ['non-hex fingerprint', { ...validBody, previewFingerprint: 'z'.repeat(64) }],
    ['uppercase fingerprint', { ...validBody, previewFingerprint: 'A'.repeat(64) }],
    ['timestamp date', { ...validBody, asOfDate: '2026-11-06T00:00:00.000Z' }],
    ['impossible date', { ...validBody, asOfDate: '2026-02-30' }],
  ])('rejects %s without calling the service', async (_name, body) => {
    const response = await apply(body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
    expect(mockApply).not.toHaveBeenCalled();
  });

  it('passes through apply conflicts and their blockers', async () => {
    mockApply.mockRejectedValueOnce(new AppError(
      409,
      'APPLY_BLOCKED',
      'Recommendation cannot be applied',
      { blockers: ['FUTURE_WORKOUT_LOGGED'] },
    ));

    const response = await apply();

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      data: null,
      error: {
        code: 'APPLY_BLOCKED',
        details: { blockers: ['FUTURE_WORKOUT_LOGGED'] },
      },
    });
  });

  it('returns ownership-checked revision history newest first from the service', async () => {
    const revisions = [{ id: 'revision-2' }, { id: 'revision-1' }];
    mockListRevisions.mockResolvedValueOnce(revisions);

    const response = await api(`/api/plans/${planId}/revisions`, { headers: authHeaders });

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toEqual({ data: revisions, error: null });
    expect(mockListRevisions).toHaveBeenCalledWith(planId, 'user-1');
  });

  it('does not leak another user plan through revision history', async () => {
    mockListRevisions.mockRejectedValueOnce(new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'));

    const response = await api(`/api/plans/${planId}/revisions`, { headers: authHeaders });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ data: null, error: { code: 'PLAN_NOT_FOUND' } });
  });

  it('requires authentication for apply and history', async () => {
    const applyResponse = await api(`/api/plans/${planId}/recommendation/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'apply-1' },
      body: JSON.stringify(validBody),
    });
    const historyResponse = await api(`/api/plans/${planId}/revisions`);

    expect(applyResponse.status).toBe(401);
    expect(historyResponse.status).toBe(401);
    expect(mockApply).not.toHaveBeenCalled();
    expect(mockListRevisions).not.toHaveBeenCalled();
  });
});
