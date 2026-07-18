import { test, expect } from '@playwright/test';
import { setupAuthenticatedPage } from '../helpers/auth';
import { createMockDashboardData } from '../helpers/mock-data';

test.describe('Dashboard', () => {

  test('loads and displays dashboard metrics', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockDashboardData();

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('Loading dashboard...')).not.toBeVisible({ timeout: 10000 });

    await expect(page.getByText('Monthly', { exact: true })).toBeVisible();
    await expect(page.getByText('Streak', { exact: true })).toBeVisible();
    await expect(page.getByText('This Week', { exact: true })).toBeVisible();
    await expect(page.getByText('Personal Records')).toBeVisible();
    await expect(page.getByText('5K')).toBeVisible();
    await expect(page.getByText('10K')).toBeVisible();
    await expect(page.getByText('Half Marathon')).toBeVisible();
    await expect(page.getByText('Marathon', { exact: true })).toBeVisible();
    await expect(page.getByText('Pace Trend')).toBeVisible();
    await expect(page.getByText('Recent Activity')).toBeVisible();
  });

  test('displays personal record data', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockDashboardData();

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('4:24 min/km')).toBeVisible();
  });

  test('shows empty state for PRs when no records exist', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockDashboardData();
    mockData.data.personalRecords = [];

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('—')).toHaveCount(4);
  });

  test('displays recent activity list', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockDashboardData();

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('Morning run, felt strong')).toBeVisible();
    await expect(page.getByText('River Trail')).toBeVisible();
  });

  test('shows empty recent activity state', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockDashboardData();
    mockData.data.recentActivity = [];

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('No recent workouts yet')).toBeVisible();
  });

  test('shows error state on API failure', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Failed to load dashboard data' },
        }),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('Failed to load dashboard data')).toBeVisible();
  });

  test('loading state appears then resolves', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.route('**/api/dashboard', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(createMockDashboardData()),
      });
    });

    await page.goto('/dashboard');
    await expect(page.getByText('Loading dashboard...')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Loading dashboard...')).not.toBeVisible({ timeout: 10000 });
  });

  test('navigates to log workout from dashboard empty state link', async ({ page }) => {
    await setupAuthenticatedPage(page);
    const mockData = createMockDashboardData();
    mockData.data.recentActivity = [];

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockData),
      });
    });

    await page.goto('/dashboard');
    await page.getByRole('link', { name: 'Log your first workout' }).click();
    await page.waitForURL('/log');
  });
});
