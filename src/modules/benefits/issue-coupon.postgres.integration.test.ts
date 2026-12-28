import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authPrisma } from "@/lib/auth/session";
import {
  issueCoupon,
  reconcileGlobalCouponQueueCounter,
  updateGlobalCouponDrawConfig,
} from "./issue-coupon";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL Pix Premio fixed global queue", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (enabled) {
    if (!databaseUrl) throw new Error("DATABASE_URL is required for Pix Premio queue integration tests");
    const parsed = new URL(databaseUrl);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname)
      || parsed.pathname.replace(/^\//, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run Pix Premio queue tests outside local meuvalepix_test");
    }
  }

  const suffix = randomUUID();
  const storeIds: string[] = [];
  const userIds: string[] = [];
  const purchaseIds: string[] = [];
  let previousConfig: {
    batchSize: number; winnersPerBatch: number; version: number; updatedById: string | null;
  } | null | undefined;
  let previousQueue: {
    id: string; storeId: string | null; currentBatchId: string | null;
    currentBatchSequence: number; currentBatchCount: number; nextBatchSequence: number;
  } | null | undefined;
  let previousGlobalBatchIds: string[] = [];

  async function createStore(label: string) {
    const adminId = `it-pix-premio-admin-${suffix}-${label}`;
    const cashierId = `it-pix-premio-cashier-${suffix}-${label}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({
      data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" },
    });
    const store = await authPrisma.store.create({
      data: { name: `Pix Premio Queue ${label} ${suffix}`, adminUserId: adminId, commissionRateBasisPoints: 2000 },
    });
    storeIds.push(store.id);
    await authPrisma.user.create({
      data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id },
    });
    return { store, cashierId, adminId };
  }

  async function setConfig(actorId: string) {
    return updateGlobalCouponDrawConfig({ actorId, batchSize: 200, winnersPerBatch: 1 });
  }

  async function issue(cashierId: string, key: string) {
    const idempotencyKey = `it-pix-premio-${suffix}-${key}`;
    const purchase = await authPrisma.purchase.create({
      data: {
        productCode: "PIX_PREMIO",
        cashierId,
        status: "CONFIRMED",
        paymentMethod: "CASH",
        totalCents: 500,
        idempotencyKey,
        confirmedAt: new Date(),
      },
    });
    purchaseIds.push(purchase.id);
    return issueCoupon({
      issuedById: cashierId,
      idempotencyKey,
      purchaseAmountCents: 500,
      purchaseId: purchase.id,
    });
  }

  async function currentGlobalBatch() {
    const queue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    if (!queue.currentBatchId) throw new Error("Global queue has no current batch");
    const batch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: queue.currentBatchId } });
    return { queue, batch };
  }

  beforeAll(async () => {
    await authPrisma.$connect();
    previousConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } }).then((value) => value
      ? { batchSize: value.batchSize, winnersPerBatch: value.winnersPerBatch, version: value.version, updatedById: value.updatedById }
      : null);
    previousQueue = await authPrisma.couponQueueState.findUnique({ where: { id: "global" } }).then((value) => value
      ? {
        id: value.id, storeId: value.storeId, currentBatchId: value.currentBatchId,
        currentBatchSequence: value.currentBatchSequence, currentBatchCount: value.currentBatchCount,
        nextBatchSequence: value.nextBatchSequence,
      }
      : null);
    previousGlobalBatchIds = (await authPrisma.couponBatch.findMany({
      where: { storeId: null }, select: { id: true },
    })).map((batch) => batch.id);

    if (previousQueue?.currentBatchId || (previousQueue?.currentBatchCount ?? 0) !== 0) {
      throw new Error("Global queue must be empty before isolated integration tests");
    }
    const existingGlobalCoupons = await authPrisma.coupon.count({ where: { batch: { storeId: null } } });
    if (existingGlobalCoupons !== 0) {
      throw new Error("Global queue already contains coupons; refusing to modify shared test data");
    }
  });

  afterAll(async () => {
    // Restore the queue pointer before deleting test-created batches.
    if (previousQueue === null) {
      await authPrisma.couponQueueState.deleteMany({ where: { id: "global" } });
    } else if (previousQueue) {
      await authPrisma.couponQueueState.upsert({
        where: { id: "global" },
        create: previousQueue,
        update: {
          storeId: previousQueue.storeId,
          currentBatchId: previousQueue.currentBatchId,
          currentBatchSequence: previousQueue.currentBatchSequence,
          currentBatchCount: previousQueue.currentBatchCount,
          nextBatchSequence: previousQueue.nextBatchSequence,
        },
      });
    }

    if (storeIds.length) await authPrisma.coupon.deleteMany({ where: { storeId: { in: storeIds } } });
    if (purchaseIds.length) await authPrisma.purchase.deleteMany({ where: { id: { in: purchaseIds } } });

    const createdGlobalBatches = await authPrisma.couponBatch.findMany({
      where: { storeId: null, id: { notIn: previousGlobalBatchIds } },
      select: { id: true },
    });
    const createdBatchIds = createdGlobalBatches.map((batch) => batch.id);
    if (createdBatchIds.length) {
      await authPrisma.auditEvent.deleteMany({ where: { entityId: { in: createdBatchIds } } });
      await authPrisma.coupon.deleteMany({ where: { batchId: { in: createdBatchIds } } });
      await authPrisma.couponBatch.deleteMany({ where: { id: { in: createdBatchIds } } });
    }

    if (previousConfig === null) {
      await authPrisma.couponDrawConfig.deleteMany({ where: { id: "global" } });
    } else if (previousConfig) {
      await authPrisma.couponDrawConfig.upsert({
        where: { id: "global" },
        create: { id: "global", ...previousConfig },
        update: previousConfig,
      });
    }
    if (userIds.length) await authPrisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    if (storeIds.length) await authPrisma.store.deleteMany({ where: { id: { in: storeIds } } });
    if (userIds.length) await authPrisma.user.deleteMany({ where: { id: { in: userIds } } });
    await authPrisma.$disconnect();
  });

  it("uses one 200-title queue across stores and applies the 50/30/20 distribution", async () => {
    const first = await createStore("shared-a");
    const second = await createStore("shared-b");
    await setConfig(first.adminId);

    const results = [];
    for (let offset = 0; offset < 200; offset += 10) {
      const wave = await Promise.all(Array.from({ length: 10 }, (_, index) => {
        const number = offset + index;
        const origin = number % 2 === 0 ? first : second;
        return issue(origin.cashierId, `shared-${number}`);
      }));
      results.push(...wave);
    }

    const drawn = results[199]!;
    expect(drawn.batch?.status).toBe("DRAWN");
    expect(drawn.batch?.batchSize).toBe(200);
    expect(drawn.batch?.winnersPerBatch).toBe(1);
    const members = await authPrisma.coupon.findMany({
      where: { batchId: drawn.batch!.id },
      select: {
        storeId: true, status: true, purchaseAmountCents: true,
        commissionRateBasisPoints: true, platformFeeCents: true, prizeContributionCents: true,
      },
    });
    expect(members).toHaveLength(200);
    expect(new Set(members.map((member) => member.storeId))).toEqual(new Set([first.store.id, second.store.id]));
    expect(members.filter((member) => member.status === "WINNER")).toHaveLength(1);
    expect(members.every((member) => member.purchaseAmountCents === 500
      && member.commissionRateBasisPoints === 2000
      && member.platformFeeCents === 150
      && member.prizeContributionCents === 250)).toBe(true);

    const snapshot = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: drawn.batch!.id } });
    expect(snapshot.totalCommissionCents).toBe(20_000);
    expect(snapshot.prizePoolCents).toBe(50_000);
    expect(snapshot.platformShareCents).toBe(30_000);
    expect(snapshot.bankReservedCents).toBe(0);
    expect(snapshot.prizePerWinnerCents).toBe(50_000);
    expect(snapshot.prizeRuleVersion).toBe(3);

    const { queue, batch: next } = await currentGlobalBatch();
    expect(queue.currentBatchCount).toBe(0);
    expect(next.storeId).toBeNull();
    expect(next.batchSize).toBe(200);
    expect(next.winnersPerBatch).toBe(1);
  });

  it("rejects variable group sizes and refuses to mix legacy coupons into the new rule", async () => {
    const store = await createStore("fixed-config");
    await expect(updateGlobalCouponDrawConfig({
      actorId: store.adminId, batchSize: 100, winnersPerBatch: 1,
    })).rejects.toThrow("COUPON_SHARED_DRAW_CONFIG_FIXED");

    await setConfig(store.adminId);
    const legacyPurchase = await authPrisma.purchase.create({
      data: {
        productCode: "PIX_PREMIO", cashierId: store.cashierId, status: "CONFIRMED",
        paymentMethod: "CASH", totalCents: 500, idempotencyKey: `it-pix-premio-${suffix}-legacy`,
        confirmedAt: new Date(),
      },
    });
    purchaseIds.push(legacyPurchase.id);
    await authPrisma.coupon.create({
      data: {
        publicCode: `LEGACY-${suffix}`, idempotencyKey: legacyPurchase.idempotencyKey,
        purchaseAmountCents: 3000, commissionRateBasisPoints: 500, platformFeeCents: 150,
        storeId: store.store.id, issuedById: store.cashierId,
        batchId: (await currentGlobalBatch()).batch.id, purchaseId: legacyPurchase.id,
      },
    });
    await expect(issue(store.cashierId, "blocked-legacy-mix")).rejects.toThrow("COUPON_BATCH_LEGACY_RULES_NEED_DRAIN");
  });

  it("audits and blocks queue counter divergence, then reconciles only the counter", async () => {
    const store = await createStore("divergence");
    await setConfig(store.adminId);
    await issue(store.cashierId, "divergence-1");
    await issue(store.cashierId, "divergence-2");
    const { queue, batch } = await currentGlobalBatch();
    await authPrisma.couponQueueState.update({
      where: { id: "global" }, data: { currentBatchCount: queue.currentBatchCount - 1 },
    });

    await expect(issue(store.cashierId, "divergence-blocked")).rejects.toThrow("COUPON_QUEUE_COUNTER_DIVERGENCE");
    expect(await authPrisma.auditEvent.count({
      where: { action: "COUPON_QUEUE_COUNTER_DIVERGENCE", entityId: batch.id },
    })).toBeGreaterThanOrEqual(1);

    const reconciled = await reconcileGlobalCouponQueueCounter(store.adminId);
    expect(reconciled.reconciledCount).toBe(2);
    expect(reconciled.previousCount).toBe(1);
    const queueAfter = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    expect(queueAfter.currentBatchCount).toBe(2);
    await issue(store.cashierId, "divergence-after-reconcile");
    expect((await currentGlobalBatch()).queue.currentBatchCount).toBe(3);
  });
});
