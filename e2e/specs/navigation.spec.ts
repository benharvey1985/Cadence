import { test, expect } from '@playwright/test';
import { setupAuthenticatedPage } from '../helpers/auth';
import {
  createMockDashboardData,
  createMockWeeklyData,
  createMockClubsData,
  createMockFriendsData,
  createMockPendingRequestsData,
  createMockFeedData,
  createMockConversationsData,
} from '../helpers/mock-data';

test.describe('Navigation & Layout', () => {

  test('nav links navigate to correct pages', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockDashboardData()) });
    });
    await page.route('**/api/workouts/weekly*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockWeeklyData()) });
    });
    await page.route('**/api/clubs', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockClubsData()) });
    });
    await page.route('**/api/friends', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockFriendsData()) });
    });
    await page.route('**/api/friends/pending', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockPendingRequestsData()) });
    });
    await page.route('**/api/feed*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockFeedData()) });
    });
    await page.route('**/api/messages/conversations', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockConversationsData()) });
    });

    await page.goto('/dashboard');
    await page.waitForURL('/dashboard');

    await page.click('a:has-text("Week")');
    await page.waitForURL('/week');

    await page.click('a:has-text("Feed")');
    await page.waitForURL('/feed');

    await page.click('a:has-text("Clubs")');
    await page.waitForURL('/clubs');

    await page.click('a:has-text("Friends")');
    await page.waitForURL('/friends');

    await page.click('a:has-text("Messages")');
    await page.waitForURL('/messages');
  });

  test('logo links to dashboard', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockDashboardData()) });
    });

    await page.goto('/dashboard');
    await page.click('a:has-text("Cadence")');
    await page.waitForURL('/dashboard');
  });

  test('log workout button in nav navigates to log page', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.goto('/dashboard');
    await page.click('a:has-text("Log Workout")');
    await page.waitForURL('/log');
  });

  test('active nav link has active styling', async ({ page }) => {
    await setupAuthenticatedPage(page);

    await page.route('**/api/dashboard', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockDashboardData()) });
    });

    await page.goto('/dashboard');

    const dashboardLink = page.locator('nav a:has-text("Dashboard")');
    const linkColor = await dashboardLink.evaluate((el) => window.getComputedStyle(el).color);
    expect(linkColor).not.toBe('rgb(107, 114, 128)');
  });
});
