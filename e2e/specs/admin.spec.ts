import { test, expect } from '@playwright/test';
import { setupAdminPage } from '../helpers/auth';
import {
  createMockAdminUsersData,
  createMockHealthData,
  createMockBackupsData,
  createMockLogsData,
} from '../helpers/mock-data';

test.describe('Admin Pages', () => {

  test.describe('Users Management', () => {

    test('loads and displays users table', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/users*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockAdminUsersData()),
        });
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      await expect(page.getByText('test@example.com').first()).toBeVisible();
      await expect(page.getByText('admin@example.com').first()).toBeVisible();
    });

    test('shows admin badge for admin users', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/users*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockAdminUsersData()),
        });
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      await expect(page.getByText('admin').first()).toBeVisible();
    });

    test('shows active/disabled status badges', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/users*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockAdminUsersData()),
        });
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      await expect(page.getByText('Active').first()).toBeVisible();
      await expect(page.getByText('Disabled').first()).toBeVisible();
    });

    test('displays confirmation dialog before toggling user', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/users*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockAdminUsersData()),
        });
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      const toggleBtn = page.locator('button').filter({ hasText: /Disable|Enable/ }).first();
      await toggleBtn.waitFor({ state: 'visible', timeout: 5000 });
      await toggleBtn.click();

      await expect(page.getByText('Are you sure')).toBeVisible();
      await expect(page.getByText('Cancel')).toBeVisible();
    });

    test('toggle-active endpoint called for toggle', async ({ page }) => {
      await setupAdminPage(page);

      let capturedUrl = '';
      await page.route('**/api/admin/users**', async (route) => {
        if (route.request().method() === 'PUT') {
          capturedUrl = route.request().url();
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null, error: null }) });
        } else {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockAdminUsersData()) });
        }
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      const toggleBtn = page.getByRole('button', { name: 'Disable' }).first();
      await toggleBtn.waitFor({ state: 'visible', timeout: 5000 });
      await toggleBtn.click();
      await page.waitForTimeout(200);
      await page.getByRole('button', { name: 'Disable' }).last().click();
      await page.waitForTimeout(300);
      expect(capturedUrl).toContain('/toggle-active');
    });

    test('search input filters users', async ({ page }) => {
      await setupAdminPage(page);

      let capturedUrl = '';
      await page.route('**/api/admin/users*', async (route) => {
        capturedUrl = route.request().url();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockAdminUsersData()),
        });
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      const searchInput = page.locator('input[placeholder*="earch"]');
      await searchInput.waitFor({ state: 'visible', timeout: 5000 });
      await searchInput.fill('test');
      await page.waitForTimeout(300);
      expect(capturedUrl).toContain('search=test');
    });
  });

  test.describe('Health Dashboard', () => {

    test('loads and displays health data', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/health', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockHealthData()),
        });
      });

      await page.goto('/admin/health');
      await page.waitForTimeout(500);

      await expect(page.getByText('Database').first()).toBeVisible();
      await expect(page.getByText('Connected').first()).toBeVisible();
      await expect(page.getByText('Memory').first()).toBeVisible();
      await expect(page.getByText('Uptime').first()).toBeVisible();
      await expect(page.getByText('Version').first()).toBeVisible();
    });
  });

  test.describe('Backups', () => {

    test('loads and displays backup list', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/backups', async (route, request) => {
        if (request.method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(createMockBackupsData()),
          });
        } else {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { jobId: 'backup-1' }, error: null }) });
        }
      });

      await page.goto('/admin/backups');
      await page.waitForTimeout(500);

      await expect(page.getByText('Database Backups').first()).toBeVisible();
      await expect(page.getByText('cadence_2026-07-17.sql').first()).toBeVisible();
      await expect(page.getByText('1.0 MB').first()).toBeVisible();
    });

    test('shows empty backup state', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/backups', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [], error: null }),
        });
      });

      await page.goto('/admin/backups');
      await page.waitForTimeout(500);

      await expect(page.getByText('No backups yet')).toBeVisible();
    });

    test('create backup button works', async ({ page }) => {
      await setupAdminPage(page);

      let createCalled = false;
      await page.route('**/api/admin/backup', async (route) => {
        createCalled = true;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { jobId: 'new-backup' }, error: null }) });
      });

      await page.route('**/api/admin/backups', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockBackupsData()) });
      });

      await page.goto('/admin/backups');
      await page.waitForTimeout(500);

      await page.getByRole('button', { name: 'Create Backup' }).click();
      await page.waitForTimeout(200);
      expect(createCalled).toBe(true);
    });
  });

  test.describe('Log Viewer', () => {

    test('loads and displays log lines', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/logs*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockLogsData()),
        });
      });

      await page.goto('/admin/logs');
      await page.waitForTimeout(500);

      await expect(page.getByText('Log Viewer').first()).toBeVisible();
      await expect(page.getByText('Server started').first()).toBeVisible();
      await expect(page.getByText('Slow request detected').first()).toBeVisible();
      await expect(page.getByText('Database query failed').first()).toBeVisible();
    });

    test('auto-refresh toggle is visible', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/logs*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockLogsData()),
        });
      });

      await page.goto('/admin/logs');
      await page.waitForTimeout(500);

      await expect(page.getByRole('button', { name: /Auto-refresh/i })).toBeVisible();
    });
  });

  test.describe('Navigation', () => {

    test('admin sidebar navigation links work', async ({ page }) => {
      await setupAdminPage(page);

      await page.route('**/api/admin/users*', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockAdminUsersData()) });
      });

      await page.route('**/api/admin/health', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockHealthData()) });
      });

      await page.route('**/api/admin/backups', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockBackupsData()) });
      });

      await page.route('**/api/admin/logs*', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockLogsData()) });
      });

      await page.goto('/admin/users');
      await page.waitForTimeout(500);

      await expect(page.getByText(/Users \(\d+\)/)).toBeVisible();

      await page.getByRole('link', { name: 'Health' }).click();
      await page.waitForURL('/admin/health');
      await expect(page.getByText('Database').first()).toBeVisible();

      await page.getByRole('link', { name: 'Backups' }).click();
      await page.waitForURL('/admin/backups');
      await expect(page.getByText('Database Backups').first()).toBeVisible();

      await page.getByRole('link', { name: 'Logs' }).click();
      await page.waitForURL('/admin/logs');
      await expect(page.getByText('Log Viewer').first()).toBeVisible();
    });
  });
});
