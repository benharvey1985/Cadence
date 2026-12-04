import { test, expect } from '@playwright/test';
import { setupAuthenticatedPage } from '../helpers/auth';
import { createMockWeeklyData } from '../helpers/mock-data';

test.describe('Weekly View', () => {

  test('loads and displays weekly calendar', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockWeeklyData();

    await page.route('**/api/workouts/weekly*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/week');
    await page.waitForTimeout(1000);

    await expect(page.getByText('Week of')).toBeVisible();

    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (const day of dayNames) {
      const dayCells = page.locator(`div:has(> div:has-text("${day}"))`).first();
      await expect(page.getByText(day, { exact: true }).first()).toBeVisible();
    }
  });

  test('shows rest day for empty day cells', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockWeeklyData();

    await page.route('**/api/workouts/weekly*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/week');
    await page.waitForTimeout(1000);

    const restDays = page.getByText('Rest day');
    await expect(restDays.first()).toBeVisible();
  });

  test('shows error state on API failure', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.route('**/api/workouts/weekly*', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Failed to load weekly data' },
        }),
      });
    });

    await page.goto('/week');
    await page.waitForTimeout(500);

    await expect(page.getByText('Failed to load weekly data')).toBeVisible();
  });

  test('week navigation buttons work', async ({ page }) => {
    await setupAuthenticatedPage(page);

    let callCount = 0;
    await page.route('**/api/workouts/weekly*', async (route) => {
      callCount++;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(createMockWeeklyData()),
      });
    });

    await page.goto('/week');
    await expect(page.getByText('Week of')).toBeVisible();

    const prevBtn = page.locator('button').filter({ hasText: '←' });
    const nextBtn = page.locator('button').filter({ hasText: '→' });

    if (await prevBtn.count() > 0) {
      await prevBtn.click();
    }
    if (await nextBtn.count() > 0) {
      await nextBtn.click();
    }

    expect(callCount).toBeGreaterThanOrEqual(2);
  });

  test('renders log workout page', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.goto('/log');
    await page.waitForTimeout(500);

    await expect(page.getByRole('heading', { name: 'Log Workout' })).toBeVisible();
    await expect(page.locator('#date')).toBeVisible();
    await expect(page.locator('#distance')).toBeVisible();
    await expect(page.locator('#duration')).toBeVisible();
    await expect(page.locator('#effort')).toBeVisible();
  });

  test('log workout form shows advanced fields toggle', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.goto('/log');

    await page.getByRole('button', { name: '+ Advanced' }).click();
    await expect(page.locator('#hrAvg')).toBeVisible();
    await expect(page.locator('#elevation')).toBeVisible();
    await expect(page.locator('#temperature')).toBeVisible();
    await expect(page.locator('#weather')).toBeVisible();
    await expect(page.locator('#routeName')).toBeVisible();
    await expect(page.locator('#shoes')).toBeVisible();
  });

  test('log workout submits successfully', async ({ page }) => {
    await setupAuthenticatedPage(page);

    let capturedBody: string | null = null;
    await page.route('**/api/workouts', async (route, request) => {
      if (request.method() === 'POST') {
        capturedBody = request.postData();
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: { id: 'new-log-1' }, error: null }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockWeeklyData()),
        });
      }
    });

    await page.goto('/log');
    await page.waitForTimeout(500);
    await page.locator('#date').fill('2026-07-18');
    await page.locator('#distance').fill('10.5');
    await page.locator('#duration').fill('55');
    await page.locator('button[type="submit"]').click();

    await page.waitForTimeout(500);

    expect(capturedBody).not.toBeNull();
    if (capturedBody) {
      const parsed = JSON.parse(capturedBody);
      expect(parsed.date).toBe('2026-07-18');
      expect(parsed.distanceKm).toBe(10.5);
      expect(parsed.durationMinutes).toBe(55);
    }
  });
});
