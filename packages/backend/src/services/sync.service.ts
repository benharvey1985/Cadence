import { eq, and, gt, sql } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { AppError } from '../middleware/error.middleware';

interface SyncChanges {
  created: Record<string, unknown>[];
  updated: Record<string, unknown>[];
  deleted: string[];
}

interface PushPayload {
  [tableName: string]: SyncChanges;
}

interface PullResult {
  changes: {
    workout_logs: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
    plans: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
    plan_weeks: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
    plan_workouts: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
  };
  timestamp: string;
}

const MAX_PULL_RECORDS = 500;

export class SyncService {
  /**
   * Pull all records modified since lastPulledAt for the authenticated user.
   */
  static async pull(lastPulledAt: string | null, userId: string): Promise<PullResult> {
    const now = new Date().toISOString();
    const timestamp = lastPulledAt ? new Date(lastPulledAt).toISOString() : new Date(0).toISOString();
    const lastPulledDate = lastPulledAt ? new Date(lastPulledAt) : null;

    // Query each table for records updated after lastPulledAt
    const [workoutLogsData, plansData, planWeeksData, planWorkoutsData] = await Promise.all([
      db.select()
        .from(workoutLogs)
        .where(
          and(
            eq(workoutLogs.userId, userId),
            lastPulledDate
              ? gt(workoutLogs.updatedAt, lastPulledDate)
              : sql`1=1`, // full initial sync
          ),
        )
        .limit(MAX_PULL_RECORDS),

      db.select()
        .from(plans)
        .where(
          and(
            eq(plans.userId, userId),
            lastPulledDate
              ? gt(plans.updatedAt, lastPulledDate)
              : sql`1=1`,
          ),
        )
        .limit(MAX_PULL_RECORDS),

      db.select()
        .from(planWeeks)
        .where(
          lastPulledDate
            ? gt(planWeeks.updatedAt, lastPulledDate)
            : sql`1=1`,
        )
        .limit(MAX_PULL_RECORDS),

      db.select()
        .from(planWorkouts)
        .where(
          lastPulledDate
            ? gt(planWorkouts.updatedAt, lastPulledDate)
            : sql`1=1`,
        )
        .limit(MAX_PULL_RECORDS),
    ]);

    // For plan_weeks and plan_workouts, filter by user's plans
    const userPlanIds = plansData.map((p) => p.id);

    // Fetch plan IDs from the plan_weeks we got
    const filteredPlanWeeks = planWeeksData.filter((pw) => userPlanIds.includes(pw.planId));
    const filteredPlanWeekIds = filteredPlanWeeks.map((pw) => pw.id);
    const filteredPlanWorkouts = planWorkoutsData.filter((pw) => filteredPlanWeekIds.includes(pw.planWeekId));

    // Split into created vs updated — all returned as "created" for simplicity
    // WatermelonDB expects { created, updated, deleted } per table
    return {
      changes: {
        workout_logs: {
          created: workoutLogsData,
          updated: [],
          deleted: [],
        },
        plans: {
          created: plansData,
          updated: [],
          deleted: [],
        },
        plan_weeks: {
          created: filteredPlanWeeks,
          updated: [],
          deleted: [],
        },
        plan_workouts: {
          created: filteredPlanWorkouts,
          updated: [],
          deleted: [],
        },
      },
      timestamp: now,
    };
  }

  /**
   * Push locally-created changes to the server.
   * Records are upserted — if a record with the same id already exists, it's updated.
   */
  static async push(changes: PushPayload | null, userId: string): Promise<void> {
    if (!changes) return;

    const tableMap: Record<string, { upsert: (records: Record<string, unknown>[]) => Promise<void> }> = {
      workout_logs: { upsert: (records) => SyncService.upsertWorkoutLogs(records, userId) },
      plans: { upsert: (records) => SyncService.upsertPlans(records, userId) },
      plan_weeks: { upsert: (records) => SyncService.upsertPlanWeeks(records, userId) },
      plan_workouts: { upsert: (records) => SyncService.upsertPlanWorkouts(records, userId) },
    };

    for (const [tableName, syncChanges] of Object.entries(changes)) {
      const handler = tableMap[tableName];
      if (!handler) continue;

      // Process created + updated records
      const records = [...(syncChanges.created || []), ...(syncChanges.updated || [])];
      if (records.length > 0) {
        await handler.upsert(records);
      }
    }
  }

  /**
   * Main sync entry point: push local changes, pull remote changes, return result.
   */
  static async sync(
    lastPulledAt: string | null,
    changes: PushPayload | null,
    userId: string,
  ): Promise<PullResult> {
    // Push local changes first
    if (changes) {
      await SyncService.push(changes, userId);
    }

    // Then pull remote changes
    return SyncService.pull(lastPulledAt, userId);
  }

  // ---------------------------------------------------------------------------
  // Upsert helpers for each table
  // ---------------------------------------------------------------------------

  private static async upsertWorkoutLogs(records: Record<string, unknown>[], userId: string) {
    for (const record of records) {
      const id = record.id as string;
      const existing = await db.select({ id: workoutLogs.id })
        .from(workoutLogs)
        .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
        .limit(1);

      if (existing.length > 0) {
        await db.update(workoutLogs)
          .set({ ...record, userId, updatedAt: new Date().toISOString() } as any)
          .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)));
      } else {
        await db.insert(workoutLogs)
          .values({ ...record, userId } as any)
          .onConflictDoNothing({ target: workoutLogs.id });
      }
    }
  }

  private static async upsertPlans(records: Record<string, unknown>[], userId: string) {
    for (const record of records) {
      const id = record.id as string;
      const existing = await db.select({ id: plans.id })
        .from(plans)
        .where(and(eq(plans.id, id), eq(plans.userId, userId)))
        .limit(1);

      if (existing.length > 0) {
        await db.update(plans)
          .set({ ...record, userId, updatedAt: new Date().toISOString() } as any)
          .where(and(eq(plans.id, id), eq(plans.userId, userId)));
      } else {
        await db.insert(plans)
          .values({ ...record, userId } as any)
          .onConflictDoNothing({ target: plans.id });
      }
    }
  }

  private static async upsertPlanWeeks(records: Record<string, unknown>[], userId: string) {
    for (const record of records) {
      const id = record.id as string;
      const planId = record.planId as string;

      // Verify plan ownership
      const plan = await db.select({ id: plans.id })
        .from(plans)
        .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
        .limit(1);

      if (plan.length === 0) continue; // Skip if plan not owned by user

      const existing = await db.select({ id: planWeeks.id })
        .from(planWeeks)
        .where(eq(planWeeks.id, id))
        .limit(1);

      if (existing.length > 0) {
        await db.update(planWeeks)
          .set({ ...record, updatedAt: new Date().toISOString() } as any)
          .where(eq(planWeeks.id, id));
      } else {
        await db.insert(planWeeks)
          .values(record as any)
          .onConflictDoNothing({ target: planWeeks.id });
      }
    }
  }

  private static async upsertPlanWorkouts(records: Record<string, unknown>[], userId: string) {
    for (const record of records) {
      const id = record.id as string;
      const planWeekId = record.planWeekId as string;

      // Verify ownership through plan chain
      const week = await db.select({ id: planWeeks.id, planId: planWeeks.planId })
        .from(planWeeks)
        .where(eq(planWeeks.id, planWeekId))
        .limit(1);

      if (week.length === 0) continue;

      const plan = await db.select({ id: plans.id })
        .from(plans)
        .where(and(eq(plans.id, week[0].planId), eq(plans.userId, userId)))
        .limit(1);

      if (plan.length === 0) continue;

      const existing = await db.select({ id: planWorkouts.id })
        .from(planWorkouts)
        .where(eq(planWorkouts.id, id))
        .limit(1);

      if (existing.length > 0) {
        await db.update(planWorkouts)
          .set({ ...record, updatedAt: new Date().toISOString() } as any)
          .where(eq(planWorkouts.id, id));
      } else {
        await db.insert(planWorkouts)
          .values(record as any)
          .onConflictDoNothing({ target: planWorkouts.id });
      }
    }
  }
}
