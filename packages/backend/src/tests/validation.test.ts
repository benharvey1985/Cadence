import { describe, it, expect } from 'vitest';
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
} from '../config/schemas';

describe('Validation Schemas', () => {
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

  // --- Refresh Schema (refreshToken is optional — may come from httpOnly cookie) ---
  describe('refreshSchema', () => {
    it('accepts valid refresh token', () => {
      const result = refreshSchema.safeParse({
        refreshToken: 'some-refresh-token-value',
      });
      expect(result.success).toBe(true);
    });

    it('accepts empty refresh token (optional, may come from cookie)', () => {
      const result = refreshSchema.safeParse({
        refreshToken: '',
      });
      expect(result.success).toBe(true);
    });

    it('accepts missing refresh token (optional, may come from cookie)', () => {
      const result = refreshSchema.safeParse({});
      expect(result.success).toBe(true);
    });
  });

  // --- Logout Schema (refreshToken is optional — may come from httpOnly cookie) ---
  describe('logoutSchema', () => {
    it('accepts valid refresh token', () => {
      const result = logoutSchema.safeParse({
        refreshToken: 'some-refresh-token-value',
      });
      expect(result.success).toBe(true);
    });

    it('accepts empty refresh token (optional, may come from cookie)', () => {
      const result = logoutSchema.safeParse({
        refreshToken: '',
      });
      expect(result.success).toBe(true);
    });
  });
});
