import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planSafetyLocks } from '../db/schema/plan-safety-locks';
import { AppError } from '../middleware/error.middleware';

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type SafetyLockReasonCode = 'pain' | 'illness' | 'injury';

export class SafetyLockService {
  /** Lock the owning plan row to serialize all safety transitions for that plan. */
  static async lockPlanRow(tx: DbTransaction, planId: string, userId: string) {
    const [plan] = await tx.select()
      .from(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .limit(1)
      .for('update');

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return plan;
  }

  /**
   * Activate a lock only when the caller has observed a qualifying transition.
   * Callers must hold the plan row lock in the same transaction.
   */
  static async activateForLog(
    tx: DbTransaction,
    planId: string,
    sourceLogId: string,
    reasonCode: SafetyLockReasonCode | null,
  ) {
    if (!reasonCode) return null;

    const [activeLock] = await tx.select()
      .from(planSafetyLocks)
      .where(and(eq(planSafetyLocks.planId, planId), eq(planSafetyLocks.status, 'active')))
      .limit(1);

    if (activeLock) return activeLock;

    const [lock] = await tx.insert(planSafetyLocks).values({
      planId,
      status: 'active',
      reasonCode,
      sourceLogId,
    }).returning();

    return lock;
  }

  static async getActiveForPlan(planId: string, userId: string) {
    const [result] = await db.select({ lock: planSafetyLocks })
      .from(planSafetyLocks)
      .innerJoin(plans, and(eq(plans.id, planSafetyLocks.planId), eq(plans.userId, userId)))
      .where(and(eq(planSafetyLocks.planId, planId), eq(planSafetyLocks.status, 'active')))
      .limit(1);

    return result?.lock ?? null;
  }

  static async getActive(planId: string, userId: string) {
    const [plan] = await db.select({ id: plans.id })
      .from(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .limit(1);

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return this.getActiveForPlan(planId, userId);
  }

  static async clear(
    planId: string,
    lockId: string,
    userId: string,
    note?: string,
  ) {
    return db.transaction(async (tx) => {
      await this.lockPlanRow(tx, planId, userId);

      const [activeLock] = await tx.select()
        .from(planSafetyLocks)
        .where(and(
          eq(planSafetyLocks.id, lockId),
          eq(planSafetyLocks.planId, planId),
          eq(planSafetyLocks.status, 'active'),
        ))
        .limit(1);

      if (!activeLock) {
        throw new AppError(404, 'SAFETY_LOCK_NOT_FOUND', 'Active safety lock not found');
      }

      const [clearedLock] = await tx.update(planSafetyLocks)
        .set({
          status: 'cleared',
          clearedAt: new Date(),
          clearedByUserId: userId,
          ...(note !== undefined && { note }),
        })
        .where(and(
          eq(planSafetyLocks.id, lockId),
          eq(planSafetyLocks.planId, planId),
          eq(planSafetyLocks.status, 'active'),
        ))
        .returning();

      if (!clearedLock) {
        throw new AppError(409, 'SAFETY_LOCK_CLEAR_CONFLICT', 'Safety lock was already cleared');
      }

      return clearedLock;
    });
  }
}
