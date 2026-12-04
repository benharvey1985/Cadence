export const MOCK_USER = {
  id: 'user-1',
  email: 'test@example.com',
  name: 'Test Runner',
  isAdmin: false,
};

export const MOCK_ADMIN_USER = {
  id: 'admin-1',
  email: 'admin@example.com',
  name: 'Admin User',
  isAdmin: true,
};

export const MOCK_ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.mock-token';
export const MOCK_REFRESH_TOKEN = 'mock-refresh-token';

export function createMockAuthResponse(user = MOCK_USER) {
  return {
    data: {
      accessToken: MOCK_ACCESS_TOKEN,
      user,
    },
    error: null,
  };
}

// Cookie-mode refresh response: no refreshToken, matching the real web contract.
export function createMockRefreshResponse(user = MOCK_USER) {
  return {
    data: {
      accessToken: MOCK_ACCESS_TOKEN,
      user,
    },
    error: null,
  };
}

export function createMockMeResponse(user = MOCK_USER) {
  return {
    data: {
      id: user.id,
      email: user.email,
      name: user.name,
      isAdmin: user.isAdmin,
    },
    error: null,
  };
}

export function createMockDashboardData() {
  return {
    data: {
      monthlyMileage: [
        { month: '2026-01', totalDistance: 120.5, runCount: 15 },
        { month: '2026-02', totalDistance: 145.3, runCount: 18 },
        { month: '2026-03', totalDistance: 168.7, runCount: 20 },
        { month: '2026-04', totalDistance: 152.1, runCount: 17 },
        { month: '2026-05', totalDistance: 189.4, runCount: 22 },
        { month: '2026-06', totalDistance: 175.8, runCount: 19 },
      ],
      paceTrend: [
        { week: '2026-W22', avgPace: 5.32, runCount: 4 },
        { week: '2026-W23', avgPace: 5.28, runCount: 5 },
        { week: '2026-W24', avgPace: 5.25, runCount: 4 },
        { week: '2026-W25', avgPace: 5.19, runCount: 5 },
        { week: '2026-W26', avgPace: 5.15, runCount: 6 },
      ],
      currentStreak: 7,
      recentActivity: [
        {
          id: 'log-1',
          date: '2026-07-17',
          distanceKm: '10.5',
          durationMinutes: 52,
          perceivedEffort: 7,
          notes: 'Morning run, felt strong',
          pace: 4.95,
          routeName: 'River Trail',
        },
        {
          id: 'log-2',
          date: '2026-07-16',
          distanceKm: '8.2',
          durationMinutes: 40,
          perceivedEffort: 6,
          notes: null,
          pace: 4.88,
          routeName: null,
        },
      ],
      personalRecords: [
        { targetDistance: 5, distanceKm: '5.0', durationMinutes: 22, pace: 4.4, date: '2026-06-15' },
        { targetDistance: 10, distanceKm: '10.0', durationMinutes: 48, pace: 4.8, date: '2026-07-01' },
      ],
      weeklyTotal: 35.2,
    },
    error: null,
  };
}

export function createMockWeeklyData() {
  return {
    data: {
      weekStart: '2026-07-13',
      weekEnd: '2026-07-19',
      weekNumber: 3,
      phase: 'base',
      days: [
        {
          dayIndex: 1,
          workouts: [
            {
              id: 'pw-1',
              dayIndex: 1,
              workoutType: 'easy_run',
              description: 'Easy recovery run',
              distanceKm: '8.0',
              durationMinutes: 45,
              paceTarget: '5:30-6:00 min/km',
              status: 'planned',
              actual: null,
            },
          ],
        },
        {
          dayIndex: 3,
          workouts: [
            {
              id: 'pw-2',
              dayIndex: 3,
              workoutType: 'tempo',
              description: 'Tempo run at threshold pace',
              distanceKm: '10.0',
              durationMinutes: 50,
              paceTarget: '4:45-5:00 min/km',
              status: 'logged',
              actual: {
                id: 'log-3',
                date: '2026-07-16',
                distanceKm: '10.2',
                durationMinutes: 48,
                perceivedEffort: 8,
                notes: 'Felt great',
              },
            },
          ],
        },
      ],
      freeFormDays: [],
    },
    error: null,
  };
}

export function createMockClubsData() {
  return {
    data: [
      {
        id: 'club-1',
        name: 'Morning Runners',
        description: 'Early birds who love to run',
        createdBy: 'user-2',
        isPublic: true,
        memberCount: 12,
        createdAt: '2026-01-15T08:00:00Z',
        updatedAt: '2026-07-01T08:00:00Z',
      },
      {
        id: 'club-2',
        name: 'Trail Blazers',
        description: 'Off-road running enthusiasts',
        createdBy: 'user-3',
        isPublic: true,
        memberCount: 8,
        createdAt: '2026-02-20T10:00:00Z',
        updatedAt: '2026-06-15T10:00:00Z',
      },
    ],
    error: null,
  };
}

export function createMockClubDetailData() {
  return {
    data: {
      id: 'club-1',
      name: 'Morning Runners',
      description: 'Early birds who love to run',
      createdBy: 'user-2',
      isPublic: true,
      memberCount: 12,
      createdAt: '2026-01-15T08:00:00Z',
      updatedAt: '2026-07-01T08:00:00Z',
      creator: { id: 'user-2', name: 'Jane Doe', email: 'jane@example.com' },
      members: [
        { id: 'cm-1', userId: 'user-2', role: 'admin', joinedAt: '2026-01-15T08:00:00Z', user: { id: 'user-2', name: 'Jane Doe', email: 'jane@example.com' } },
        { id: 'cm-2', userId: 'user-1', role: 'member', joinedAt: '2026-02-01T08:00:00Z', user: { id: 'user-1', name: 'Test Runner', email: 'test@example.com' } },
      ],
    },
    error: null,
  };
}

export function createMockLeaderboardData() {
  return {
    data: [
      { userId: 'user-2', name: 'Jane Doe', totalDistance: 85.3, runCount: 10 },
      { userId: 'user-1', name: 'Test Runner', totalDistance: 62.1, runCount: 8 },
    ],
    meta: { clubId: 'club-1' },
    error: null,
  };
}

export function createMockFriendsData() {
  return {
    data: [
      {
        id: 'fs-1',
        friend: { id: 'user-2', name: 'Jane Doe', email: 'jane@example.com' },
        since: '2026-03-01T08:00:00Z',
      },
    ],
    error: null,
  };
}

export function createMockPendingRequestsData() {
  return {
    data: [
      {
        id: 'fs-pending-1',
        requester: { id: 'user-3', name: 'Bob Smith', email: 'bob@example.com' },
        createdAt: '2026-07-10T08:00:00Z',
      },
    ],
    error: null,
  };
}

export function createMockFeedData() {
  return {
    data: [
      {
        id: 'feed-1',
        user: { id: 'user-2', name: 'Jane Doe' },
        workout: {
          id: 'log-5',
          date: '2026-07-17',
          distanceKm: '15.0',
          durationMinutes: 75,
          perceivedEffort: 8,
          notes: 'Long run Sunday!',
          pace: 5.0,
        },
        privacy: 'public',
        createdAt: '2026-07-17T09:00:00Z',
      },
    ],
    meta: { nextCursor: 'cursor-abc' },
    error: null,
  };
}

export function createMockConversationsData() {
  return {
    data: [
      {
        partner: { id: 'user-2', name: 'Jane Doe', email: 'jane@example.com' },
        lastMessageAt: '2026-07-17T08:30:00Z',
        lastMessageBody: 'See you at the track!',
        unreadCount: 2,
      },
    ],
    error: null,
  };
}

export function createMockMessagesData() {
  return {
    data: [
      { id: 'msg-1', senderId: 'user-2', receiverId: 'user-1', body: 'Hey, ready for tomorrow?', createdAt: '2026-07-16T18:00:00Z', readAt: '2026-07-16T18:05:00Z' },
      { id: 'msg-2', senderId: 'user-1', receiverId: 'user-2', body: 'Yes! Meet at 6am?', createdAt: '2026-07-16T18:10:00Z', readAt: '2026-07-16T18:15:00Z' },
      { id: 'msg-3', senderId: 'user-2', receiverId: 'user-1', body: 'See you at the track!', createdAt: '2026-07-17T08:30:00Z', readAt: null },
    ],
    error: null,
  };
}

export function createMockAdminUsersData() {
  return {
    data: [
      { id: 'user-1', email: 'test@example.com', name: 'Test Runner', isAdmin: false, isActive: true, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'admin-1', email: 'admin@example.com', name: 'Admin User', isAdmin: true, isActive: true, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'user-disabled', email: 'disabled@example.com', name: 'Disabled User', isAdmin: false, isActive: false, createdAt: '2026-02-15T00:00:00Z' },
    ],
    meta: { total: 3, page: 1, limit: 20 },
    error: null,
  };
}

export function createMockHealthData() {
  return {
    data: {
      dbStatus: 'connected',
      memory: { heapUsed: 128, heapTotal: 512, rss: 256 },
      uptime: 86400,
      uptimeHuman: '1 day',
      version: '0.1.0',
      poolTotalCount: 5,
      timestamp: new Date().toISOString(),
    },
    error: null,
  };
}

export function createMockBackupsData() {
  return {
    data: [
      { filename: 'cadence_2026-07-17.sql', sizeBytes: 1048576, createdAt: '2026-07-17T00:00:00Z' },
      { filename: 'cadence_2026-07-16.sql', sizeBytes: 987654, createdAt: '2026-07-16T00:00:00Z' },
    ],
    error: null,
  };
}

export function createMockLogsData() {
  return {
    data: {
      lines: [
        '{"level":"info","time":"2026-07-17T10:00:00Z","msg":"Server started","pid":1234}',
        '{"level":"warn","time":"2026-07-17T10:01:00Z","msg":"Slow request detected","duration":5120}',
        '{"level":"error","time":"2026-07-17T10:02:00Z","msg":"Database query failed","error":"connection timeout"}',
      ],
    },
    error: null,
  };
}
