import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock TemplateService
// ---------------------------------------------------------------------------
const { mockListAll, mockGetById } = vi.hoisted(() => ({
  mockListAll: vi.fn<(data: any) => any>(),
  mockGetById: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/template.service', () => ({
  TemplateService: {
    listAll: mockListAll,
    getById: mockGetById,
  },
}));

// ---------------------------------------------------------------------------
// Test server setup
// ---------------------------------------------------------------------------
let server: Server;
let port: number;

const baseUrl = (): string => `http://localhost:${port}`;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      port = (server.address() as AddressInfo).port;
      resolve();
    });
  });
});

afterAll(() => {
  server?.close();
});

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body };
}

// ---------------------------------------------------------------------------
// Template route tests
// ---------------------------------------------------------------------------
describe('Template Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/templates', () => {
    it('returns 200 with template list', async () => {
      const mockTemplates = [
        {
          id: 'uuid-1',
          name: '5K Beginner',
          description: 'Build from couch to 5K in 8 weeks',
          distanceKm: '5.00',
          defaultDurationWeeks: 8,
          defaultDaysPerWeek: 3,
        },
        {
          id: 'uuid-2',
          name: '10K Beginner',
          description: 'Step up to 10K in 10 weeks',
          distanceKm: '10.00',
          defaultDurationWeeks: 10,
          defaultDaysPerWeek: 4,
        },
        {
          id: 'uuid-3',
          name: 'Half Marathon',
          description: 'Conquer the half marathon in 14 weeks',
          distanceKm: '21.10',
          defaultDurationWeeks: 14,
          defaultDaysPerWeek: 5,
        },
      ];
      mockListAll.mockResolvedValueOnce(mockTemplates);

      const res = await api('/api/templates');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockTemplates, error: null });
      expect(mockListAll).toHaveBeenCalledOnce();
    });

    it('returns 200 with empty array when no templates', async () => {
      mockListAll.mockResolvedValueOnce([]);

      const res = await api('/api/templates');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: [], error: null });
    });
  });

  describe('GET /api/templates/:id', () => {
    it('returns 200 with template detail including config', async () => {
      const mockTemplate = {
        id: 'uuid-1',
        name: '5K Beginner',
        description: 'Build from couch to 5K in 8 weeks',
        distanceKm: '5.00',
        defaultDurationWeeks: 8,
        defaultDaysPerWeek: 3,
        config: {
          phases: {
            base: { percentage: 0.40, weeklyMileageIncrease: 0.10 },
            build: { percentage: 0.35, weeklyMileageIncrease: 0.08 },
            peak: { percentage: 0.15, weeklyMileageIncrease: 0.05 },
            taper: { percentage: 0.10, weeklyMileageDecrease: 0.20 },
          },
          intensityZones: {
            easy: { paceBufferPerKm: '+75s' },
            tempo: { paceOffsetPerKm: '-15s' },
            interval: { paceOffsetPerKm: '-30s', repetitions: [400, 800] },
            longRun: { paceBufferPerKm: '+60s' },
          },
          defaultDurationWeeks: 8,
          defaultDaysPerWeek: 3,
        },
        createdAt: '2026-07-17T00:00:00.000Z',
        updatedAt: '2026-07-17T00:00:00.000Z',
      };
      mockGetById.mockResolvedValueOnce(mockTemplate);

      const res = await api('/api/templates/uuid-1');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockTemplate, error: null });
      expect(mockGetById).toHaveBeenCalledWith('uuid-1');
    });

    it('returns 404 for nonexistent template', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockGetById.mockRejectedValueOnce(
        new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found'),
      );

      const res = await api('/api/templates/nonexistent-id');

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'TEMPLATE_NOT_FOUND', message: 'Template not found' },
      });
    });
  });
});
