import { type Page } from '@playwright/test';
import {
  MOCK_USER,
  MOCK_ACCESS_TOKEN,
  MOCK_REFRESH_TOKEN,
  createMockAuthResponse,
  createMockMeResponse,
} from './mock-data';

export async function setupAuth({
  page,
  user = MOCK_USER,
}: {
  page: Page;
  user?: typeof MOCK_USER;
}) {
  await page.goto('/login');

  await page.route('**/api/auth/login', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(createMockAuthResponse(user)),
    });
  });

  await page.route('**/api/auth/me', async (route) => {
    const token = route.request().headers()['authorization'];
    if (!token) {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }) });
    } else {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(createMockMeResponse(user)),
      });
    }
  });

  return { MOCK_ACCESS_TOKEN, MOCK_REFRESH_TOKEN };
}

export async function loginAsUser(page: Page, user = MOCK_USER) {
  await setupAuth({ page, user });

  await page.fill('#email', user.email);
  await page.fill('#password', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('/dashboard');
}

export async function setupAuthenticatedPage(page: Page, user = MOCK_USER) {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.mock-token');
    localStorage.setItem('refreshToken', 'mock-refresh-token');
  });

  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(createMockMeResponse(user)),
    });
  });
}

export async function setupAdminPage(page: Page) {
  await setupAuthenticatedPage(page, {
    id: 'admin-1',
    email: 'admin@example.com',
    name: 'Admin User',
    isAdmin: true,
  });
}
