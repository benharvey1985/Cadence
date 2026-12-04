import { describe, it, expect } from 'vitest';
import {
  registerSchema,
  createPlanSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
} from '../config/schemas';

describe('Validation Schemas', () => {
  describe('createPlanSchema scheduling fields', () => {
    const legacyPayload = {
      templateId: '550e8400-e29b-41d4-a716-446655440000',
      raceDate: '2026-04-01',
      daysPerWeek: 3,
      durationWeeks: 12,
    };

    it('keeps legacy clients valid without startDate/timeZone', () => {
      expect(createPlanSchema.safeParse(legacyPayload).success).toBe(true);
    });

    it('preserves optional beginner startDate and UTC timeZone', () => {
      const result = createPlanSchema.parse({
        ...legacyPayload,
        startDate: '2026-01-04',
        timeZone: 'UTC',
      });
      expect(result).toMatchObject({ startDate: '2026-01-04', timeZone: 'UTC' });
    });

    it('rejects invalid startDate and non-UTC timeZone', () => {
      expect(createPlanSchema.safeParse({ ...legacyPayload, startDate: '2026-02-30' }).success).toBe(false);
      expect(createPlanSchema.safeParse({ ...legacyPayload, timeZone: 'America/New_York' }).success).toBe(false);
    });
  });

  // --- Register Schema ---
  describe('registerSchema', () => {
    it('accepts valid email and password', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
      });
      expect(result.success).toBe(true);
    });

    it('accepts valid data with optional name', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
        name: 'Test User',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.name).toBe('Test User');
      }
    });

    it('rejects invalid email', () => {
      const result = registerSchema.safeParse({
        email: 'not-an-email',
        password: 'password123',
      });
      expect(result.success).toBe(false);
    });

    it('rejects password shorter than 8 characters', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: '1234567',
      });
      expect(result.success).toBe(false);
    });

    it('rejects missing email', () => {
      const result = registerSchema.safeParse({
        password: 'password123',
      });
      expect(result.success).toBe(false);
    });

    it('rejects missing password', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
      });
      expect(result.success).toBe(false);
    });

    it('accepts name as optional (field not provided)', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.name).toBeUndefined();
      }
    });
  });

  // --- Login Schema ---
  describe('loginSchema', () => {
    it('accepts valid email and password', () => {
      const result = loginSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
      });
      expect(result.success).toBe(true);
    });

    it('rejects invalid email', () => {
      const result = loginSchema.safeParse({
        email: 'bad-email',
        password: 'password123',
      });
      expect(result.success).toBe(false);
    });

    it('rejects empty password', () => {
      const result = loginSchema.safeParse({
        email: 'user@example.com',
        password: '',
      });
      expect(result.success).toBe(false);
    });
  });

  // --- Refresh Schema ---
  describe('refreshSchema', () => {
    it('accepts valid refresh token', () => {
      const result = refreshSchema.safeParse({
        refreshToken: 'some-refresh-token-value',
      });
      expect(result.success).toBe(true);
    });

    it('rejects empty refresh token', () => {
      const result = refreshSchema.safeParse({
        refreshToken: '',
      });
      expect(result.success).toBe(false);
    });

    it('accepts a missing refresh token for cookie-only clients', () => {
      expect(refreshSchema.safeParse({}).success).toBe(true);
      expect(refreshSchema.optional().safeParse(undefined).success).toBe(true);
    });
  });

  // --- Logout Schema ---
  describe('logoutSchema', () => {
    it('accepts valid refresh token', () => {
      const result = logoutSchema.safeParse({
        refreshToken: 'some-refresh-token-value',
      });
      expect(result.success).toBe(true);
    });

    it('rejects empty refresh token', () => {
      const result = logoutSchema.safeParse({
        refreshToken: '',
      });
      expect(result.success).toBe(false);
    });
  });
});
