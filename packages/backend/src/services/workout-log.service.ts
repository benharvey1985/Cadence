import { eq, and, inArray, isNull, between, sql } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';
import { planWorkouts } from '../db/schema/plan-workouts';
import { planWeeks } from '../db/schema/plan-weeks';
import { plans } from '../db/schema/plans';
import { AppError } from '../middleware/error.middleware';
import { DashboardService } from './dashboard.service';
import type { CreateWorkoutLogInput, UpdateWorkoutLogInput } from '../config/schemas';

export class WorkoutLogService {
  static async create(userId: string, input: CreateWorkoutLogInput) {
    // If planWorkoutId is provided, verify it belongs to the user via plan chain
    if (input.planWorkoutId) {
      const [planWorkout] = await db.select()
        .from(planWorkouts)
        .where(eq(planWorkouts.id, input.planWorkoutId))
        .limit(1);

      if (!planWorkout) {
        throw new AppError(400, 'PLAN_WORKOUT_NOT_FOUND', 'Planned workout not found');
      }

      // Verify the plan owning this workout belongs to the user
      const [week] = await db.select()
        .from(planWeeks)
        .where(eq(planWeeks.id, planWorkout.planWeekId))
        .limit(1);

      if (week) {
        const [plan] = await db.select()
          .from(plans)
          .where(and(eq(plans.id, week.planId), eq(plans.userId, userId)))
          .limit(1);

        if (!plan) {
          throw new AppError(400, 'PLAN_WORKOUT_NOT_FOUND', 'Planned workout does not belong to user');
        }
      }
    }

    const [log] = await db.insert(workoutLogs).values({
      userId,
      planWorkoutId: input.planWorkoutId ?? null,
      date: input.date,
      distanceKm: String(input.distanceKm),
      durationMinutes: input.durationMinutes,
      perceivedEffort: input.perceivedEffort ?? null,
      notes: input.notes ?? null,
      heartRateAvg: input.heartRateAvg ?? null,
      heartRateMax: input.heartRateMax ?? null,
      elevationGain: input.elevationGain ?? null,
      temperature: input.temperature ?? null,
      weatherConditions: input.weatherConditions ?? null,
      routeName: input.routeName ?? null,
      shoes: input.shoes ?? null,
    }).returning();

    return log;
  }

  static async update(id: string, userId: string, input: UpdateWorkoutLogInput) {
    const updateData: Record<string, unknown> = {};

    if (input.planWorkoutId !== undefined) updateData.planWorkoutId = input.planWorkoutId;
    if (input.date !== undefined) updateData.date = input.date;
    if (input.distanceKm !== undefined) updateData.distanceKm = String(input.distanceKm);
    if (input.durationMinutes !== undefined) updateData.durationMinutes = input.durationMinutes;
    if (input.perceivedEffort !== undefined) updateData.perceivedEffort = input.perceivedEffort;
    if (input.notes !== undefined) updateData.notes = input.notes;
    if (input.heartRateAvg !== undefined) updateData.heartRateAvg = input.heartRateAvg;
    if (input.heartRateMax !== undefined) updateData.heartRateMax = input.heartRateMax;
    if (input.elevationGain !== undefined) updateData.elevationGain = input.elevationGain;
    if (input.temperature !== undefined) updateData.temperature = input.temperature;
    if (input.weatherConditions !== undefined) updateData.weatherConditions = input.weatherConditions;
    if (input.routeName !== undefined) updateData.routeName = input.routeName;
    if (input.shoes !== undefined) updateData.shoes = input.shoes;

    const [log] = await db.update(workoutLogs)
      .set(updateData)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .returning();

    if (!log) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }

    return log;
  }

  static async delete(id: string, userId: string) {
    const [log] = await db.delete(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .returning();

    if (!log) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }
  }

  static async getById(id: string, userId: string) {
    const [log] = await db.select()
      .from(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)));

    if (!log) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }

    return log;
  }

  static async getPersonalRecords(userId: string) {
    return DashboardService.getPersonalRecords(userId);
  }

  static async getWeeklyView(userId: string, dateStr: string) {
    // Parse date and compute week start (Sunday = dayIndex 0)
    const d = new Date(dateStr);
    const day = d.getDay();
    const weekStart = new Date(d);
    weekStart.setDate(d.getDate() - day);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const weekStartISO = weekStart.toISOString();
    const weekEndISO = weekEnd.toISOString();

    // Format dates for DB comparison (YYYY-MM-DD)
    const fmtWeekStart = weekStartISO.slice(0, 10);
    const fmtWeekEnd = weekEndISO.slice(0, 10);

    // Find user's active plan
    const activePlan = await db.query.plans.findFirst({
      where: and(eq(plans.userId, userId), eq(plans.status, 'active')),
    });

    if (!activePlan) {
      // No active plan — return only free-form logs
      const freeFormLogs = await db.select()
        .from(workoutLogs)
        .where(
          and(
            eq(workoutLogs.userId, userId),
            isNull(workoutLogs.planWorkoutId),
            between(workoutLogs.date, fmtWeekStart, fmtWeekEnd),
          ),
        );

      return {
        weekStart: weekStartISO,
        weekEnd: weekEndISO,
        weekNumber: null,
        phase: null,
        days: [],
        freeFormDays: freeFormLogs.map((log) => ({ ...log, status: 'logged' as const })),
      };
    }

    // Calculate week number relative to plan start
    const planCreatedAt = new Date(activePlan.createdAt);
    const msDiff = weekStart.getTime() - planCreatedAt.getTime();
    const weekNumber = Math.floor(msDiff / (7 * 24 * 60 * 60 * 1000)) + 1;

    // Find the planWeek for this week number
    const planWeek = await db.query.planWeeks.findFirst({
      where: and(eq(planWeeks.planId, activePlan.id), eq(planWeeks.weekNumber, weekNumber)),
      with: {
        workouts: {
          orderBy: (wo: { dayIndex: number }, { asc }: { asc: (col: unknown) => unknown }) => [asc(wo.dayIndex)],
        },
      },
    });

    if (!planWeek) {
      // Week outside plan range — check for free-form logs only
      const freeFormLogs = await db.select()
        .from(workoutLogs)
        .where(
          and(
            eq(workoutLogs.userId, userId),
            isNull(workoutLogs.planWorkoutId),
            between(workoutLogs.date, fmtWeekStart, fmtWeekEnd),
          ),
        );

      return {
        weekStart: weekStartISO,
        weekEnd: weekEndISO,
        weekNumber,
        phase: null,
        days: [],
        freeFormDays: freeFormLogs.map((log) => ({ ...log, status: 'logged' as const })),
      };
    }

    // Extract planWorkoutIds from the week's workouts
    const weekWorkouts = (planWeek as any).workouts as Array<{ id: string; dayIndex: number; workoutType: string; description: string | null; distanceKm: string | null; durationMinutes: number | null; paceTarget: string | null }>;
    const planWorkoutIds = weekWorkouts
      .filter((wo) => wo.id)
      .map((wo) => wo.id);

    // Batch-fetch logs matching these plan workouts
    const logs = planWorkoutIds.length > 0
      ? await db.select()
          .from(workoutLogs)
          .where(
            and(
              inArray(workoutLogs.planWorkoutId, planWorkoutIds),
              eq(workoutLogs.userId, userId),
            ),
          )
      : [];

    // Build a Map<planWorkoutId, workoutLog>
    const logMap = new Map<string, typeof logs[0]>();
    for (const log of logs) {
      if (log.planWorkoutId) {
        logMap.set(log.planWorkoutId, log);
      }
    }

    // Build days array with planned + actual data
    const days = weekWorkouts.map((wo) => {
      const actual = wo.id ? (logMap.get(wo.id) ?? null) : null;
      return {
        ...wo,
        actual,
        status: actual ? 'logged' as const : 'planned' as const,
      };
    });

    // Fetch free-form logs for this week
    const freeFormLogs = await db.select()
      .from(workoutLogs)
      .where(
        and(
          eq(workoutLogs.userId, userId),
          isNull(workoutLogs.planWorkoutId),
          between(workoutLogs.date, fmtWeekStart, fmtWeekEnd),
        ),
      );

    return {
      weekStart: weekStartISO,
      weekEnd: weekEndISO,
      weekNumber,
      phase: planWeek.phase,
      days,
      freeFormDays: freeFormLogs.map((log) => ({ ...log, status: 'logged' as const })),
    };
  }
}
