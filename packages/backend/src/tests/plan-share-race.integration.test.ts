import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { PlanService } from '../services/plan.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

describeDatabase('plan share idempotency (real PostgreSQL)', () => {
  const userIds: string[] = [];
  const templateIds: string[] = [];
  const planIds: string[] = [];

  async function createUser(label: string) {
    const [user] = await db.insert(users).values({
      email: `plan-share-race-${label}-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name: `Share Race ${label}`,
    }).returning();
    userIds.push(user.id);
    return user;
  }

  async function createSourcePlan(ownerId: string) {
    const [template] = await db.insert(planTemplates).values({
      slug: `share-race-${randomUUID()}`,
      name: 'Share Race Template',
      distanceKm: '10.00',
      defaultDurationWeeks: 4,
      defaultDaysPerWeek: 3,
      config: {} as never,
    }).returning();
    templateIds.push(template.id);

    const [plan] = await db.insert(plans).values({
      userId: ownerId,
      templateId: template.id,
      name: 'Share Race Plan',
      raceDate: '2027-01-01',
      startDate: '2026-12-05',
      daysPerWeek: 3,
      durationWeeks: 4,
    }).returning();
    planIds.push(plan.id);

    const [week] = await db.insert(planWeeks).values({
      planId: plan.id,
      weekNumber: 1,
      phase: 'base',
    }).returning();
    await db.insert(planWorkouts).values({
      planWeekId: week.id,
      dayIndex: 1,
      workoutType: 'easy_run',
      distanceKm: '5.00',
    });

    return plan;
  }

  beforeAll(async () => {
    await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      migrationsFolder: defaultMigrationsFolder(),
    });
  });

  afterEach(async () => {
    // Covers both the source plan and the recipient's copies (planIds only tracks sources).
    if (userIds.length > 0) {
      await db.delete(plans).where(inArray(plans.userId, userIds));
    }
    if (templateIds.length > 0) {
      await db.delete(planTemplates).where(inArray(planTemplates.id, templateIds));
      templateIds.length = 0;
    }
    if (userIds.length > 0) {
      await db.delete(users).where(inArray(users.id, userIds));
      userIds.length = 0;
    }
    planIds.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('two concurrent shares of one plan resolve to one copy and leave one row', async () => {
    const sender = await createUser('sender');
    const recipient = await createUser('recipient');
    const source = await createSourcePlan(sender.id);

    const [first, second] = await Promise.all([
      PlanService.share(source.id, sender.id, { recipientEmail: recipient.email }),
      PlanService.share(source.id, sender.id, { recipientEmail: recipient.email }),
    ]);

    expect(first).toBe(second);

    const rows = await db.select({ id: plans.id }).from(plans).where(and(
      eq(plans.userId, recipient.id),
      eq(plans.sharedFromPlanId, source.id),
    ));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(first);
  });

  it('re-sharing after the recipient resumes the copy returns that copy', async () => {
    const sender = await createUser('resume-sender');
    const recipient = await createUser('resume-recipient');
    const source = await createSourcePlan(sender.id);

    const copyId = await PlanService.share(source.id, sender.id, { recipientEmail: recipient.email });
    await db.update(plans).set({ status: 'active', updatedAt: sql`now()` }).where(eq(plans.id, copyId));

    await expect(
      PlanService.share(source.id, sender.id, { recipientEmail: recipient.email }),
    ).resolves.toBe(copyId);

    const rows = await db.select({ id: plans.id }).from(plans).where(and(
      eq(plans.userId, recipient.id),
      eq(plans.sharedFromPlanId, source.id),
    ));
    expect(rows).toHaveLength(1);
  });
});
