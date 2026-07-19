import { sql, eq, and, gte, lte, desc } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';

export class DashboardService {
  static async getDashboardData(userId: string) {
    const [monthlyMileage, paceTrend, currentStreak, recentActivity, personalRecords, weeklyTotal] =
      await Promise.all([
        this.getMonthlyMileage(userId),
        this.getPaceTrend(userId),
        this.getRunningStreak(userId),
        this.getRecentActivity(userId),
        this.getPersonalRecords(userId),
        this.getWeeklyTotal(userId),
      ]);
    return {
      monthlyMileage: monthlyMileage.map((m) => ({
        ...m,
        totalDistance: Number(m.totalDistance),
        runCount: Number(m.runCount),
      })),
      paceTrend: paceTrend.map((p) => ({
        ...p,
        avgPace: Number(p.avgPace),
        runCount: Number(p.runCount),
      })),
      currentStreak,
      recentActivity: recentActivity.map((r) => ({
        ...r,
        pace: Number(r.pace),
        durationMinutes: Number(r.durationMinutes),
      })),
      personalRecords: personalRecords.map((pr) => ({
        ...pr,
        pace: Number(pr.pace),
        durationMinutes: Number(pr.durationMinutes),
        distanceKm: typeof pr.distanceKm === 'string' ? pr.distanceKm : String(pr.distanceKm),
      })),
      weeklyTotal: Number(weeklyTotal),
    };
  }

  static async getMonthlyMileage(userId: string, monthsBack = 12) {
    return db.select({
      month: sql<string>`to_char(${workoutLogs.date}, 'YYYY-MM')`,
      totalDistance: sql<number>`COALESCE(SUM(${workoutLogs.distanceKm}::numeric), 0)`,
      runCount: sql<number>`COUNT(*)`,
    })
      .from(workoutLogs)
      .where(
        and(
          eq(workoutLogs.userId, userId),
          gte(workoutLogs.date, sql`CURRENT_DATE - INTERVAL '${sql.raw(String(monthsBack))} months'`),
        ),
      )
      .groupBy(sql`to_char(${workoutLogs.date}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${workoutLogs.date}, 'YYYY-MM')`);
  }

  static async getPaceTrend(userId: string, weeks = 10) {
    return db.select({
      week: sql<string>`to_char(${workoutLogs.date}, 'IYYY-"W"IW')`,
      avgPace: sql<number>`AVG(${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0))`,
      runCount: sql<number>`COUNT(*)`,
    })
      .from(workoutLogs)
      .where(
        and(
          eq(workoutLogs.userId, userId),
          gte(workoutLogs.date, sql`CURRENT_DATE - INTERVAL '${sql.raw(String(weeks * 7))} days'`),
        ),
      )
      .groupBy(sql`to_char(${workoutLogs.date}, 'IYYY-"W"IW')`)
      .orderBy(sql`to_char(${workoutLogs.date}, 'IYYY-"W"IW')`);
  }

  static async getRunningStreak(userId: string): Promise<number> {
    // Phase 1: Gaps-and-islands SQL to find consecutive-day groups (streak islands)
    // NOTE: ROW_NUMBER uses ASC ordering for correct gaps-and-islands grouping
    const result = await db.execute<{
      grp: string;
      streak_length: number;
      streak_end: string;
      streak_start: string;
    }>(sql`
      WITH daily AS (
        SELECT DISTINCT ${workoutLogs.date} as active_date
        FROM ${workoutLogs}
        WHERE ${eq(workoutLogs.userId, userId)}
          AND ${workoutLogs.date} >= CURRENT_DATE - INTERVAL '120 days'
      ),
      with_gaps AS (
        SELECT
          active_date,
          active_date - (ROW_NUMBER() OVER (ORDER BY active_date ASC))::integer AS grp
        FROM daily
      ),
      streak_groups AS (
        SELECT
          grp,
          COUNT(*) AS streak_length,
          MAX(active_date) AS streak_end,
          MIN(active_date) AS streak_start
        FROM with_gaps
        GROUP BY grp
        ORDER BY streak_end DESC
      )
      SELECT * FROM streak_groups
    `);

    const rows = result.rows;

    // Phase 2: Grace day adjustment in TypeScript
    // Allow up to GRACE_DAYS_PER_MONTH of gaps between streak islands
    // without breaking the streak.
    const GRACE_DAYS_PER_MONTH = 2;

    if (rows.length === 0) return 0;

    // Start with the most recent streak
    let adjustedStreak = Number(rows[0].streak_length);
    let currentStreakEnd = new Date(rows[0].streak_end);

    // Walk backwards through streak islands, merging ones separated by grace-eligible gaps
    for (let i = 1; i < rows.length; i++) {
      const prevEnd = new Date(rows[i].streak_end);
      const gapDays = Math.round(
        (currentStreakEnd.getTime() - prevEnd.getTime()) / (1000 * 60 * 60 * 24)
      ) - 1;

      if (gapDays <= 0) continue; // no gap or overlap, already consecutive

      const monthsBetween = (currentStreakEnd.getTime() - new Date(rows[i].streak_start).getTime()) /
        (1000 * 60 * 60 * 24 * 30.44);
      const allowedGrace = Math.max(1, Math.round(monthsBetween * GRACE_DAYS_PER_MONTH));

      if (gapDays <= allowedGrace) {
        // Merge: add the gap days + the island's streak count
        adjustedStreak += gapDays + Number(rows[i].streak_length);
        currentStreakEnd = new Date(rows[i].streak_end);
      } else {
        // Gap too large — stop; the streak is broken
        break;
      }
    }

    return adjustedStreak;
  }

  static async getRecentActivity(userId: string, limit = 10) {
    return db.select({
      id: workoutLogs.id,
      date: workoutLogs.date,
      distanceKm: workoutLogs.distanceKm,
      durationMinutes: workoutLogs.durationMinutes,
      perceivedEffort: workoutLogs.perceivedEffort,
      notes: workoutLogs.notes,
      pace: sql<number>`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`,
      routeName: workoutLogs.routeName,
    })
      .from(workoutLogs)
      .where(eq(workoutLogs.userId, userId))
      .orderBy(desc(workoutLogs.date))
      .limit(limit);
  }

  static async getPersonalRecords(userId: string) {
    const raceDistances = [5, 10, 21.1, 42.2];
    const tolerance = 0.05;
    const results: Array<{
      targetDistance: number;
      distanceKm: string;
      durationMinutes: number;
      pace: number;
      date: string;
    }> = [];

    for (const targetKm of raceDistances) {
      const minKm = (targetKm * (1 - tolerance)).toFixed(2);
      const maxKm = (targetKm * (1 + tolerance)).toFixed(2);

      const [pr] = await db.select({
        distanceKm: workoutLogs.distanceKm,
        durationMinutes: workoutLogs.durationMinutes,
        pace: sql<number>`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`,
        date: workoutLogs.date,
      })
        .from(workoutLogs)
        .where(
          and(
            eq(workoutLogs.userId, userId),
            gte(workoutLogs.distanceKm, minKm),
            lte(workoutLogs.distanceKm, maxKm),
            sql`${workoutLogs.durationMinutes} IS NOT NULL`,
          ),
        )
        .orderBy(sql`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`)
        .limit(1);

      if (pr) {
        results.push({
          targetDistance: targetKm,
          distanceKm: pr.distanceKm,
          durationMinutes: pr.durationMinutes,
          pace: pr.pace,
          date: pr.date,
        });
      }
    }

    return results;
  }

  static async getWeeklyTotal(userId: string) {
    const [result] = await db.select({
      total: sql<number>`COALESCE(SUM(${workoutLogs.distanceKm}::numeric), 0)`,
    })
      .from(workoutLogs)
      .where(
        and(
          eq(workoutLogs.userId, userId),
          gte(workoutLogs.date, sql`DATE_TRUNC('week', CURRENT_DATE)::date`),
        ),
      );
    return result?.total ?? 0;
  }
}
