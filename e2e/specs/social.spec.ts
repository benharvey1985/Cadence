import { test, expect } from '@playwright/test';
import { setupAuthenticatedPage } from '../helpers/auth';
import {
  createMockClubsData,
  createMockClubDetailData,
  createMockLeaderboardData,
  createMockFriendsData,
  createMockPendingRequestsData,
  createMockFeedData,
  createMockConversationsData,
  createMockMessagesData,
} from '../helpers/mock-data';

test.describe('Social Features', () => {

  test.describe('Clubs', () => {

    test('loads and displays clubs list', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/clubs', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockClubsData()),
        });
      });

      await page.goto('/clubs');
      await page.waitForTimeout(500);

      await expect(page.getByRole('heading', { name: 'Clubs' })).toBeVisible();
      await expect(page.getByText('Morning Runners')).toBeVisible();
      await expect(page.getByText('Trail Blazers')).toBeVisible();
      await expect(page.getByText('12 members')).toBeVisible();
      await expect(page.getByText('8 members')).toBeVisible();
    });

    test('shows empty state when no clubs exist', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/clubs', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [], error: null }),
        });
      });

      await page.goto('/clubs');
      await page.waitForTimeout(500);

      await expect(page.getByText('No clubs found')).toBeVisible();
    });

    test('create club form toggle works', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/clubs', async (route, request) => {
        if (request.method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(createMockClubsData()),
          });
        } else {
          await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ data: {}, error: null }) });
        }
      });

      await page.goto('/clubs');
      await page.waitForTimeout(500);

      await page.getByRole('button', { name: 'Create Club' }).click();
      await expect(page.getByText('New Club')).toBeVisible();
      await expect(page.getByPlaceholder('Club name')).toBeVisible();
      await expect(page.getByPlaceholder('Description')).toBeVisible();

      await page.getByPlaceholder('Club name').fill('New Club');
      await page.getByPlaceholder('Description').fill('Club description');
      await page.locator('button:has-text("Create Club")').last().click();
    });

    test('club detail shows members and leaderboard', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/clubs/club-1', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockClubDetailData()),
        });
      });

      await page.route('**/api/clubs/club-1/leaderboard', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockLeaderboardData()),
        });
      });

      await page.route('**/api/clubs', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockClubsData()),
        });
      });

      await page.goto('/clubs/club-1');
      await page.waitForTimeout(500);

      await expect(page.getByText('Morning Runners')).toBeVisible();
      await expect(page.getByText('Monthly Leaderboard')).toBeVisible();
      await expect(page.getByText('Jane Doe', { exact: true }).first()).toBeVisible();
    });

    test('join club button works for public clubs', async ({ page }) => {
      await setupAuthenticatedPage(page);

      // A non-member sees Join; the default mock has user-1 already in the club.
      const clubDetail = createMockClubDetailData();
      clubDetail.data.members = clubDetail.data.members.filter((m) => m.userId !== 'user-1');

      await page.route('**/api/clubs/club-1', async (route, request) => {
        if (request.method() === 'POST') {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { message: 'Joined club' }, error: null }) });
        } else {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(clubDetail) });
        }
      });

      await page.route('**/api/clubs/club-1/leaderboard', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockLeaderboardData()) });
      });

      await page.goto('/clubs/club-1');
      await page.waitForTimeout(500);

      await expect(page.getByRole('button', { name: 'Join Club' })).toBeVisible();
    });

    test('leave club button removes the current member', async ({ page }) => {
      await setupAuthenticatedPage(page);

      const deletes: string[] = [];
      await page.route('**/api/clubs/club-1/members/*', async (route) => {
        if (route.request().method() === 'DELETE') {
          deletes.push(route.request().url());
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null, error: null }) });
        } else {
          await route.fallback();
        }
      });

      await page.route('**/api/clubs/club-1', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockClubDetailData()),
        });
      });

      await page.route('**/api/clubs/club-1/leaderboard', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockLeaderboardData()) });
      });

      await page.goto('/clubs/club-1');
      await page.waitForTimeout(500);

      await page.getByRole('button', { name: 'Leave Club' }).click();
      await expect.poll(() => deletes.length).toBe(1);
      expect(deletes[0]).toContain('/clubs/club-1/members/user-1');
    });
  });

  test.describe('Friends', () => {

    test('loads and displays friends list', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/friends', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockFriendsData()),
        });
      });

      await page.route('**/api/friends/pending', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockPendingRequestsData()),
        });
      });

      await page.goto('/friends');
      await page.waitForTimeout(500);

      await expect(page.getByRole('heading', { name: 'Friends' })).toBeVisible();
      await expect(page.getByText('Jane Doe', { exact: true })).toBeVisible();
      await expect(page.getByText('Pending Requests')).toBeVisible();
      await expect(page.getByText('Bob Smith')).toBeVisible();
    });

    test('pending request accept button works', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/friends/pending', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockPendingRequestsData()) });
      });

      await page.route('**/api/friends', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockFriendsData()) });
      });

      const putRequests: string[] = [];
      await page.route('**/api/friends/*', async (route) => {
        if (route.request().method() === 'PUT') {
          putRequests.push(route.request().url());
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {}, error: null }) });
        } else {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(createMockFriendsData()) });
        }
      });

      await page.goto('/friends');
      await page.waitForTimeout(500);
      const acceptBtn = page.getByRole('button', { name: 'Accept' });
      if (await acceptBtn.count() > 0) {
        await acceptBtn.first().click();
        expect(putRequests.length).toBeGreaterThanOrEqual(1);
      }
    });
  });

  test.describe('Activity Feed', () => {

    test('loads and displays feed entries', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/feed*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockFeedData()),
        });
      });

      await page.goto('/feed');
      await page.waitForTimeout(500);

      await expect(page.getByRole('heading', { name: 'Activity Feed' })).toBeVisible();
      await expect(page.getByText('Jane Doe', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Long run Sunday!')).toBeVisible();
    });

    test('shows empty feed state', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/feed*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [], meta: { nextCursor: null }, error: null }),
        });
      });

      await page.goto('/feed');
      await page.waitForTimeout(500);

      await expect(page.getByRole('heading', { name: 'Activity Feed' })).toBeVisible();
    });
  });

  test.describe('Messages', () => {

    test('loads and displays conversations', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/messages/conversations', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockConversationsData()),
        });
      });

      await page.goto('/messages');
      await page.waitForTimeout(500);

      await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
      await expect(page.getByText('Jane Doe', { exact: true })).toBeVisible();
      await expect(page.getByText('See you at the track!')).toBeVisible();
    });

    test('shows empty conversations state', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/messages/conversations', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [], error: null }),
        });
      });

      await page.goto('/messages');
      await page.waitForTimeout(500);

      await expect(page.getByText('No conversations yet')).toBeVisible();
    });

    test('message thread loads and displays messages', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/messages/user-2', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockMessagesData()),
        });
      });

      await page.goto('/messages/user-2');
      await page.waitForTimeout(500);

      await expect(page.getByText('Hey, ready for tomorrow?')).toBeVisible();
      await expect(page.getByText('Yes! Meet at 6am?')).toBeVisible();
    });

    test('marks inbound unread messages as read when the thread opens', async ({ page }) => {
      await setupAuthenticatedPage(page);

      const readRequests: string[] = [];
      await page.route('**/api/messages/*/read', async (route) => {
        if (route.request().method() === 'PUT') {
          readRequests.push(route.request().url());
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {}, error: null }) });
        } else {
          await route.fallback();
        }
      });

      await page.route('**/api/messages/user-2', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockMessagesData()),
        });
      });

      await page.goto('/messages/user-2');
      await page.waitForTimeout(500);

      await expect(page.getByText('See you at the track!')).toBeVisible();
      // Only msg-3 is inbound and unread; msg-1 is already read, msg-2 is outgoing.
      await expect.poll(() => readRequests.length).toBe(1);
      expect(readRequests[0]).toContain('/messages/msg-3/read');
    });

    test('sends a message in thread', async ({ page }) => {
      await setupAuthenticatedPage(page);

      await page.route('**/api/messages/user-2', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockMessagesData()),
        });
      });

      await page.route('**/api/messages', async (route) => {
        const body = JSON.parse(route.request().postData() || '{}');
        expect(body.receiverId).toBe('user-2');
        expect(body.body).toBe('Sounds good!');
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: { id: 'msg-new', senderId: 'user-1', receiverId: 'user-2', body: 'Sounds good!', createdAt: new Date().toISOString(), readAt: null }, error: null }),
        });
      });

      await page.goto('/messages/user-2');
      await page.waitForTimeout(500);
      await page.locator('input[placeholder*="message"]').fill('Sounds good!');
      await page.getByRole('button', { name: 'Send' }).click();
    });
  });
});
