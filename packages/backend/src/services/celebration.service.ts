import { and, desc, eq, gt, gte, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '../db';
import { milestoneCelebrations } from '../db/schema/milestone-celebrations';
import { workoutLogs } from '../db/schema/workout-logs';
import { AppError } from '../middleware/error.middleware';
import { formatPace } from './pacing.service';
import { DashboardService } from './dashboard.service';
import { formatDuration } from './projection.service';

const TOLERANCE = 0.05;

const PR_BUCKETS = [
  { km: 5, label: '5K', title: 'New 5K personal record' },
  { km: 10, label: '10K', title: 'New 10K personal record' },
  { km: 21.1, label: 'half marathon', title: 'New half marathon personal record' },
  { km: 42.2, label: 'marathon', title: 'New marathon personal record' },
] as const;

// Long-streak thresholds deliberately exceed the dashboard's 120-day window.
const STREAK_THRESHOLDS = [3, 7, 14, 30, 60, 100, 365] as const;
const STREAK_WINDOW_DAYS = 400;

function eligibleActivity(userId: string) {
  return and(
    eq(workoutLogs.userId, userId),
    or(isNull(workoutLogs.outcome), ne(workoutLogs.outcome, 'skipped')),
    gt(workoutLogs.distanceKm, '0'),
  )!;
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function insertCelebration(row: {
  userId: string;
  kind: 'personal_record' | 'streak';
  milestoneKey: string;
  achievedOn: string;
  title: string;
  detail: string;
  metadata: Record<string, unknown>;
}) {
  return db
    .insert(milestoneCelebrations)
    .values(row)
    .onConflictDoNothing({
      target: [
        milestoneCelebrations.userId,
        milestoneCelebrations.kind,
        milestoneCelebrations.milestoneKey,
      ],
    });
}

export class CelebrationService {
  private static async syncPersonalRecords(userId: string) {
    for (const bucket of PR_BUCKETS) {
      const minKm = (bucket.km * (1 - TOLERANCE)).toFixed(2);
      const maxKm = (bucket.km * (1 + TOLERANCE)).toFixed(2);

      const rows = await db
        .select({
          id: workoutLogs.id,
          distanceKm: workoutLogs.distanceKm,
          durationMinutes: workoutLogs.durationMinutes,
          date: workoutLogs.date,
        })
        .from(workoutLogs)
        .where(
          and(
            eligibleActivity(userId),
            gte(workoutLogs.distanceKm, minKm),
            lte(workoutLogs.distanceKm, maxKm),
            sql`${workoutLogs.durationMinutes} IS NOT NULL`,
          ),
        )
        .orderBy(
          sql`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`,
          workoutLogs.date,
          workoutLogs.id,
        );

      // Improvement only: a first-ever bucket record is not a celebration.
      const best = rows[0];
      if (!best || best.distanceKm === null) continue;

      const pace = (row: (typeof rows)[number]) =>
        Number(row.durationMinutes) / Number(row.distanceKm);
      // Only a slower, earlier run proves this is an improvement rather than a first record.
      const priorInferior = rows.slice(1).find(
        (row) => pace(row) > pace(best)
          && (row.date < best.date || (row.date === best.date && row.id < best.id)),
      );
      if (!priorInferior) continue;

      const seconds = Math.round(Number(best.durationMinutes) * 60);
      const paceSeconds = Math.round(seconds / Number(best.distanceKm));

      await insertCelebration({
        userId,
        kind: 'personal_record',
        milestoneKey: `pr:${bucket.label.toLowerCase().replace(/\s+/g, '-')}:${best.id}`,
        achievedOn: best.date,
        title: bucket.title,
        detail: `${formatDuration(seconds)} · ${formatPace(paceSeconds, 'km')}`,
        metadata: {
          bucket: bucket.km,
          logId: best.id,
          distanceKm: Number(best.distanceKm),
          durationMinutes: Number(best.durationMinutes),
        },
      });
    }
  }

  private static async syncStreak(userId: string, asOfDate: string) {
    const streak = await DashboardService.getRunningStreak(userId, STREAK_WINDOW_DAYS);

    for (const threshold of STREAK_THRESHOLDS) {
      if (streak < threshold) continue;

      await insertCelebration({
        userId,
        kind: 'streak',
        milestoneKey: `streak:${threshold}`,
        achievedOn: asOfDate,
        title: `${threshold}-day running streak`,
        detail: threshold === 7 ? 'Seven days in a row. Keep it going.' : 'Keep it going.',
        metadata: { streakDays: streak, threshold },
      });
    }
  }

  private static selectPending(userId: string) {
    return db
      .select()
      .from(milestoneCelebrations)
      .where(and(eq(milestoneCelebrations.userId, userId), isNull(milestoneCelebrations.seenAt)))
      .orderBy(desc(milestoneCelebrations.createdAt));
  }

  static async syncCelebrations(userId: string, asOfDate = utcToday()) {
    await this.syncPersonalRecords(userId);
    await this.syncStreak(userId, asOfDate);
    return this.selectPending(userId);
  }

  static async listPending(userId: string) {
    return this.syncCelebrations(userId);
  }

  static async markSeen(userId: string, celebrationId: string) {
    const [row] = await db
      .update(milestoneCelebrations)
      .set({ seenAt: new Date() })
      .where(
        and(
          eq(milestoneCelebrations.id, celebrationId),
          eq(milestoneCelebrations.userId, userId),
          isNull(milestoneCelebrations.seenAt),
        ),
      )
      .returning({
        id: milestoneCelebrations.id,
        seenAt: milestoneCelebrations.seenAt,
      });

    if (!row) {
      throw new AppError(404, 'CELEBRATION_NOT_FOUND', 'Celebration not found');
    }

    return row;
  }
}
