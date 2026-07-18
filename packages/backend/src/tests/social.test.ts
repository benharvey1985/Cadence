import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock all social services
// ---------------------------------------------------------------------------
const {
  mockClubCreate, mockClubList, mockClubGetById, mockClubUpdate, mockClubDelete,
  mockClubJoin, mockClubRemoveMember, mockClubLeaderboard,
  mockFriendRequest, mockFriendAccept, mockFriendReject, mockFriendList, mockFriendListPending, mockFriendUnfriend,
  mockFeedGet,
  mockCommentList, mockCommentCreate, mockCommentDelete,
  mockMessageConversations, mockMessageThread, mockMessageSend, mockMessageMarkRead,
} = vi.hoisted(() => ({
  mockClubCreate: vi.fn<(data: any) => any>(),
  mockClubList: vi.fn<(data: any) => any>(),
  mockClubGetById: vi.fn<(data: any) => any>(),
  mockClubUpdate: vi.fn<(data: any) => any>(),
  mockClubDelete: vi.fn<(data: any) => any>(),
  mockClubJoin: vi.fn<(data: any) => any>(),
  mockClubRemoveMember: vi.fn<(data: any) => any>(),
  mockClubLeaderboard: vi.fn<(data: any) => any>(),
  mockFriendRequest: vi.fn<(data: any) => any>(),
  mockFriendAccept: vi.fn<(data: any) => any>(),
  mockFriendReject: vi.fn<(data: any) => any>(),
  mockFriendList: vi.fn<(data: any) => any>(),
  mockFriendListPending: vi.fn<(data: any) => any>(),
  mockFriendUnfriend: vi.fn<(data: any) => any>(),
  mockFeedGet: vi.fn<(data: any) => any>(),
  mockCommentList: vi.fn<(data: any) => any>(),
  mockCommentCreate: vi.fn<(data: any) => any>(),
  mockCommentDelete: vi.fn<(data: any) => any>(),
  mockMessageConversations: vi.fn<(data: any) => any>(),
  mockMessageThread: vi.fn<(data: any) => any>(),
  mockMessageSend: vi.fn<(data: any) => any>(),
  mockMessageMarkRead: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/club.service', () => ({
  ClubService: {
    create: mockClubCreate,
    list: mockClubList,
    getById: mockClubGetById,
    update: mockClubUpdate,
    delete: mockClubDelete,
    join: mockClubJoin,
    removeMember: mockClubRemoveMember,
    getLeaderboard: mockClubLeaderboard,
  },
}));

vi.mock('../services/friend.service', () => ({
  FriendService: {
    request: mockFriendRequest,
    accept: mockFriendAccept,
    reject: mockFriendReject,
    list: mockFriendList,
    listPending: mockFriendListPending,
    unfriend: mockFriendUnfriend,
  },
}));

vi.mock('../services/feed.service', () => ({
  FeedService: {
    getFeed: mockFeedGet,
  },
}));

vi.mock('../services/comment.service', () => ({
  CommentService: {
    list: mockCommentList,
    create: mockCommentCreate,
    delete: mockCommentDelete,
  },
}));

vi.mock('../services/message.service', () => ({
  MessageService: {
    getConversations: mockMessageConversations,
    getThread: mockMessageThread,
    send: mockMessageSend,
    markRead: mockMessageMarkRead,
  },
}));

// ---------------------------------------------------------------------------
// Mock JWT (for authenticate middleware)
// ---------------------------------------------------------------------------
const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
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
  return { status: res.status, body };
}

const authHeader = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-token' };

// ---------------------------------------------------------------------------
// Shared mock data
// ---------------------------------------------------------------------------
const mockClub = {
  id: 'club-uuid-1',
  name: 'Morning Runners',
  description: 'Early morning running group',
  createdBy: 'user-1',
  isPublic: true,
  memberCount: 1,
  createdAt: '2026-07-18T00:00:00.000Z',
  updatedAt: '2026-07-18T00:00:00.000Z',
};

const mockClubDetail = {
  ...mockClub,
  creator: { id: 'user-1', name: 'Runner One', email: 'runner1@test.com' },
  members: [
    {
      id: 'cm-uuid-1',
      clubId: 'club-uuid-1',
      userId: 'user-1',
      role: 'admin',
      joinedAt: '2026-07-18T00:00:00.000Z',
      user: { id: 'user-1', name: 'Runner One', email: 'runner1@test.com' },
    },
  ],
};

const mockFriendship = {
  id: 'fs-uuid-1',
  requesterId: 'user-1',
  addresseeId: 'user-2',
  status: 'accepted',
  createdAt: '2026-07-18T00:00:00.000Z',
};

const mockFeedEntry = {
  id: 'ae-uuid-1',
  userId: 'user-2',
  privacy: 'public',
  createdAt: '2026-07-18T00:00:00.000Z',
  workoutLogId: 'wl-uuid-1',
  workout: {
    id: 'wl-uuid-1',
    date: '2026-07-18',
    distanceKm: '10.50',
    durationMinutes: 55,
    perceivedEffort: 7,
    notes: 'Morning run',
  },
  user: { id: 'user-2', name: 'Runner Two', email: 'runner2@test.com' },
};

const mockComment = {
  id: 'comment-uuid-1',
  workoutLogId: 'wl-uuid-1',
  userId: 'user-1',
  body: 'Great workout!',
  createdAt: '2026-07-18T00:00:00.000Z',
  updatedAt: '2026-07-18T00:00:00.000Z',
  user: { id: 'user-1', name: 'Runner One', email: 'runner1@test.com' },
};

const mockMessage = {
  id: 'msg-uuid-1',
  senderId: 'user-1',
  receiverId: 'user-2',
  body: 'Hey, good run today!',
  readAt: null,
  createdAt: '2026-07-18T00:00:00.000Z',
};

const mockConversation = {
  partner: { id: 'user-2', name: 'Runner Two', email: 'runner2@test.com' },
  lastMessageAt: '2026-07-18T00:00:00.000Z',
  lastMessageBody: 'Hey, good run today!',
  unreadCount: 1,
};

// ---------------------------------------------------------------------------
// Social Routes Tests
// ---------------------------------------------------------------------------
describe('Club Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'runner1@test.com' });
  });

  describe('POST /api/clubs', () => {
    it('creates a club and returns 201 with response envelope', async () => {
      mockClubCreate.mockResolvedValueOnce(mockClubDetail);

      const res = await api('/api/clubs', {
        method: 'POST',
        body: JSON.stringify({ name: 'Morning Runners', description: 'Early morning group' }),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: mockClubDetail, error: null });
      expect(mockClubCreate).toHaveBeenCalledWith('user-1', { name: 'Morning Runners', description: 'Early morning group' });
    });

    it('returns 400 for missing name', async () => {
      const res = await api('/api/clubs', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
    });

    it('returns 401 without auth token', async () => {
      const res = await api('/api/clubs', {
        method: 'POST',
        body: JSON.stringify({ name: 'Test Club' }),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ data: null, error: { code: 'UNAUTHORIZED' } });
    });
  });

  describe('GET /api/clubs', () => {
    it('lists clubs and returns 200', async () => {
      mockClubList.mockResolvedValueOnce([mockClub]);

      const res = await api('/api/clubs', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: [mockClub], error: null });
      expect(mockClubList).toHaveBeenCalledWith('user-1');
    });
  });

  describe('GET /api/clubs/:id', () => {
    it('returns club detail with members', async () => {
      mockClubGetById.mockResolvedValueOnce(mockClubDetail);

      const res = await api('/api/clubs/club-uuid-1', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ id: 'club-uuid-1', name: 'Morning Runners' });
      expect(res.body.data.members).toHaveLength(1);
      expect(res.body.error).toBeNull();
    });

    it('returns 404 for nonexistent club', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockClubGetById.mockRejectedValueOnce(new AppError(404, 'CLUB_NOT_FOUND', 'Club not found'));

      const res = await api('/api/clubs/nonexistent-id', { headers: authHeader });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ data: null, error: { code: 'CLUB_NOT_FOUND', message: 'Club not found' } });
    });
  });

  describe('PUT /api/clubs/:id', () => {
    it('updates club and returns 200', async () => {
      const updatedClub = { ...mockClub, name: 'Evening Runners' };
      mockClubUpdate.mockResolvedValueOnce(updatedClub);

      const res = await api('/api/clubs/club-uuid-1', {
        method: 'PUT',
        body: JSON.stringify({ name: 'Evening Runners' }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Evening Runners');
      expect(mockClubUpdate).toHaveBeenCalledWith('club-uuid-1', 'user-1', { name: 'Evening Runners' });
    });
  });

  describe('DELETE /api/clubs/:id', () => {
    it('deletes club and returns 200', async () => {
      mockClubDelete.mockResolvedValueOnce(undefined);

      const res = await api('/api/clubs/club-uuid-1', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { message: 'Club deleted' }, error: null });
    });
  });

  describe('POST /api/clubs/:id/members', () => {
    it('joins a public club', async () => {
      mockClubJoin.mockResolvedValueOnce({ message: 'Joined club successfully' });

      const res = await api('/api/clubs/club-uuid-1/members', {
        method: 'POST',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.message).toBe('Joined club successfully');
      expect(mockClubJoin).toHaveBeenCalledWith('club-uuid-1', 'user-1');
    });
  });

  describe('DELETE /api/clubs/:id/members/:userId', () => {
    it('removes a member as admin', async () => {
      mockClubRemoveMember.mockResolvedValueOnce({ message: 'Member removed' });

      const res = await api('/api/clubs/club-uuid-1/members/user-2', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(mockClubRemoveMember).toHaveBeenCalledWith('club-uuid-1', 'user-1', 'user-2');
    });
  });

  describe('GET /api/clubs/:id/leaderboard', () => {
    it('returns leaderboard data', async () => {
      const mockLeaderboard = [
        { userId: 'user-1', totalDistance: '55.5', runCount: 5, userName: 'Runner One', userEmail: 'runner1@test.com' },
        { userId: 'user-2', totalDistance: '42.0', runCount: 4, userName: 'Runner Two', userEmail: 'runner2@test.com' },
      ];
      mockClubLeaderboard.mockResolvedValueOnce(mockLeaderboard);

      const res = await api('/api/clubs/club-uuid-1/leaderboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta).toEqual({ clubId: 'club-uuid-1' });
      expect(res.body.error).toBeNull();
    });
  });
});

describe('Friend Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'runner1@test.com' });
  });

  describe('POST /api/friends/request', () => {
    it('sends friend request and returns 201', async () => {
      mockFriendRequest.mockResolvedValueOnce({ ...mockFriendship, status: 'pending' });

      const res = await api('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ addresseeId: '550e8400-e29b-41d4-a716-446655440002' }),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('pending');
      expect(mockFriendRequest).toHaveBeenCalledWith('user-1', { addresseeId: '550e8400-e29b-41d4-a716-446655440002' });
    });

    it('returns 400 for missing addresseeId', async () => {
      const res = await api('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
    });
  });

  describe('PUT /api/friends/:id/accept', () => {
    it('accepts friend request', async () => {
      mockFriendAccept.mockResolvedValueOnce({ ...mockFriendship, status: 'accepted' });

      const res = await api('/api/friends/fs-uuid-1/accept', {
        method: 'PUT',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('accepted');
      expect(mockFriendAccept).toHaveBeenCalledWith('fs-uuid-1', 'user-1');
    });
  });

  describe('PUT /api/friends/:id/reject', () => {
    it('rejects friend request', async () => {
      mockFriendReject.mockResolvedValueOnce({ ...mockFriendship, status: 'rejected' });

      const res = await api('/api/friends/fs-uuid-1/reject', {
        method: 'PUT',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('rejected');
    });
  });

  describe('GET /api/friends', () => {
    it('lists accepted friends', async () => {
      const friendListData = [
        { id: 'fs-uuid-1', friend: { id: 'user-2', name: 'Runner Two', email: 'runner2@test.com' }, since: '2026-07-18T00:00:00.000Z' },
      ];
      mockFriendList.mockResolvedValueOnce(friendListData);

      const res = await api('/api/friends', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].friend.id).toBe('user-2');
      expect(mockFriendList).toHaveBeenCalledWith('user-1');
    });
  });

  describe('GET /api/friends/pending', () => {
    it('lists pending friend requests', async () => {
      const pendingList = [
        { id: 'fs-uuid-2', requester: { id: 'user-3', name: 'Runner Three', email: 'runner3@test.com' }, createdAt: '2026-07-18T00:00:00.000Z' },
      ];
      mockFriendListPending.mockResolvedValueOnce(pendingList);

      const res = await api('/api/friends/pending', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].requester.id).toBe('user-3');
    });
  });

  describe('DELETE /api/friends/:id', () => {
    it('unfriends a user', async () => {
      mockFriendUnfriend.mockResolvedValueOnce({ message: 'Unfriended successfully' });

      const res = await api('/api/friends/fs-uuid-1', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.message).toBe('Unfriended successfully');
    });
  });
});

describe('Feed Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'runner1@test.com' });
  });

  describe('GET /api/feed', () => {
    it('returns activity feed with entries', async () => {
      const feedData = {
        entries: [mockFeedEntry],
        nextCursor: null,
      };
      mockFeedGet.mockResolvedValueOnce(feedData);

      const res = await api('/api/feed', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].privacy).toBe('public');
      expect(res.body.data[0].workout.distanceKm).toBe('10.50');
      expect(res.body.error).toBeNull();
      expect(res.body.meta.nextCursor).toBeNull();
      expect(mockFeedGet).toHaveBeenCalledWith('user-1', undefined);
    });

    it('returns feed with pagination cursor', async () => {
      mockFeedGet.mockResolvedValueOnce({ entries: [mockFeedEntry], nextCursor: '2026-07-17T00:00:00.000Z' });

      const res = await api('/api/feed?cursor=2026-07-17T00:00:00.000Z', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(mockFeedGet).toHaveBeenCalledWith('user-1', '2026-07-17T00:00:00.000Z');
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/feed');

      expect(res.status).toBe(401);
    });

    it('returns empty feed when no friends/club activities', async () => {
      mockFeedGet.mockResolvedValueOnce({ entries: [], nextCursor: null });

      const res = await api('/api/feed', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });
  });
});

describe('Comment Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'runner1@test.com' });
  });

  describe('GET /api/workouts/:workoutLogId/comments', () => {
    it('lists comments on a workout', async () => {
      mockCommentList.mockResolvedValueOnce([mockComment]);

      const res = await api('/api/workouts/wl-uuid-1/comments', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].body).toBe('Great workout!');
      expect(res.body.data[0].user).toBeDefined();
      expect(mockCommentList).toHaveBeenCalledWith('wl-uuid-1', 'user-1');
    });
  });

  describe('POST /api/workouts/:workoutLogId/comments', () => {
    it('creates a comment and returns 201', async () => {
      mockCommentCreate.mockResolvedValueOnce(mockComment);

      const res = await api('/api/workouts/wl-uuid-1/comments', {
        method: 'POST',
        body: JSON.stringify({ body: 'Great workout!' }),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body.data.body).toBe('Great workout!');
      expect(mockCommentCreate).toHaveBeenCalledWith('wl-uuid-1', 'user-1', 'Great workout!');
    });

    it('returns 400 for missing body', async () => {
      const res = await api('/api/workouts/wl-uuid-1/comments', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/workouts/wl-uuid-1/comments', {
        method: 'POST',
        body: JSON.stringify({ body: 'Nice run!' }),
      });

      expect(res.status).toBe(401);
    });
  });

  describe('DELETE /api/workouts/:workoutLogId/comments/:id', () => {
    it('deletes own comment', async () => {
      mockCommentDelete.mockResolvedValueOnce({ message: 'Comment deleted' });

      const res = await api('/api/workouts/wl-uuid-1/comments/comment-uuid-1', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.message).toBe('Comment deleted');
      expect(mockCommentDelete).toHaveBeenCalledWith('comment-uuid-1', 'user-1');
    });
  });
});

describe('Message Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'runner1@test.com' });
  });

  describe('GET /api/messages/conversations', () => {
    it('lists conversations', async () => {
      mockMessageConversations.mockResolvedValueOnce([mockConversation]);

      const res = await api('/api/messages/conversations', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].partner.id).toBe('user-2');
      expect(res.body.data[0].unreadCount).toBe(1);
      expect(mockMessageConversations).toHaveBeenCalledWith('user-1');
    });
  });

  describe('GET /api/messages/:userId', () => {
    it('gets message thread with specific user', async () => {
      mockMessageThread.mockResolvedValueOnce([mockMessage]);

      const res = await api('/api/messages/user-2', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].body).toBe('Hey, good run today!');
      expect(mockMessageThread).toHaveBeenCalledWith('user-1', 'user-2');
    });
  });

  describe('POST /api/messages', () => {
    it('sends a message and returns 201', async () => {
      mockMessageSend.mockResolvedValueOnce(mockMessage);

      const res = await api('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ receiverId: '550e8400-e29b-41d4-a716-446655440002', body: 'Hey, good run today!' }),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body.data.body).toBe('Hey, good run today!');
      expect(mockMessageSend).toHaveBeenCalledWith('user-1', { receiverId: '550e8400-e29b-41d4-a716-446655440002', body: 'Hey, good run today!' });
    });

    it('returns 400 for missing fields', async () => {
      const res = await api('/api/messages', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ receiverId: 'user-2', body: 'Hello' }),
      });

      expect(res.status).toBe(401);
    });
  });

  describe('PUT /api/messages/:id/read', () => {
    it('marks message as read', async () => {
      const readMessage = { ...mockMessage, readAt: '2026-07-18T10:00:00.000Z' };
      mockMessageMarkRead.mockResolvedValueOnce(readMessage);

      const res = await api('/api/messages/msg-uuid-1/read', {
        method: 'PUT',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.readAt).toBeTruthy();
      expect(mockMessageMarkRead).toHaveBeenCalledWith('msg-uuid-1', 'user-1');
    });
  });
});

// ---------------------------------------------------------------------------
// Auth guard: all endpoints return 401 without token
// ---------------------------------------------------------------------------
describe('Auth Guard (401 without token)', () => {
  it('returns 401 for GET /api/clubs', async () => {
    const res = await api('/api/clubs');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ data: null, error: { code: 'UNAUTHORIZED' } });
  });

  it('returns 401 for GET /api/clubs/:id', async () => {
    const res = await api('/api/clubs/some-id');
    expect(res.status).toBe(401);
  });

  it('returns 401 for GET /api/friends', async () => {
    const res = await api('/api/friends');
    expect(res.status).toBe(401);
  });

  it('returns 401 for GET /api/friends/pending', async () => {
    const res = await api('/api/friends/pending');
    expect(res.status).toBe(401);
  });

  it('returns 401 for GET /api/feed', async () => {
    const res = await api('/api/feed');
    expect(res.status).toBe(401);
  });

  it('returns 401 for GET /api/workouts/:id/comments', async () => {
    const res = await api('/api/workouts/some-id/comments');
    expect(res.status).toBe(401);
  });

  it('returns 401 for GET /api/messages/conversations', async () => {
    const res = await api('/api/messages/conversations');
    expect(res.status).toBe(401);
  });

  it('returns 401 for GET /api/messages/:userId', async () => {
    const res = await api('/api/messages/user-2');
    expect(res.status).toBe(401);
  });
});
