import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authPrisma } from "@/lib/auth/session";
import {
  issueCoupon,
  reconcileGlobalCouponQueueCounter,
  updateGlobalCouponDrawConfig,
} from "./issue-coupon";
import { confirmPixPayment } from "@/modules/payments/confirm-payment";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL global coupon draw queue", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (enabled) {
    if (!databaseUrl) throw new Error("DATABASE_URL is required for coupon queue integration tests");
    const parsed = new URL(databaseUrl);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname)
      || parsed.pathname.replace(/^\//, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run coupon queue tests outside local meuvalepix_test");
    }
  }

  const suffix = randomUUID();
  const storeIds: string[] = [];
  const userIds: string[] = [];
  let previousConfig: {
    batchSize: number; winnersPerBatch: number; version: number; updatedById: string | null;
  } | null | undefined;
  let previousQueue: {
    id: string; storeId: string | null; currentBatchId: string | null;
    currentBatchSequence: number; currentBatchCount: number; nextBatchSequence: number;
  } | null | undefined;
  let previousGlobalBatchIds: string[] = [];

  async function createStore(label: string, rate = 1000) {
    const adminId = `it-global-admin-${suffix}-${label}`;
    const cashierId = `it-global-cashier-${suffix}-${label}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({
      data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" },
    });
    const store = await authPrisma.store.create({
      data: {
        name: `Global Queue ${label} ${suffix}`,
        adminUserId: adminId,
        commissionRateBasisPoints: rate,
        // The test issues 100 titles per store, then performs additional
        // reconciliation checks against the first store.
        couponLimit: 500,
      },
    });
    storeIds.push(store.id);
    await authPrisma.user.create({
      data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id },
    });
    return { store, cashierId, adminId };
  }

  async function issue(cashierId: string, key: string) {
    return issueCoupon({
      issuedById: cashierId,
      idempotencyKey: `it-global-${suffix}-${key}`,
      purchaseAmountCents: 500,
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
    const createdGlobalBatches = await authPrisma.couponBatch.findMany({
      where: { storeId: null, id: { notIn: previousGlobalBatchIds } },
      select: { id: true },
    });
    const createdBatchIds = createdGlobalBatches.map((batch) => batch.id);
    if (storeIds.length) {
      await authPrisma.coupon.deleteMany({ where: { storeId: { in: storeIds } } });
    }
    if (createdBatchIds.length) {
      await authPrisma.auditEvent.deleteMany({ where: { entityId: { in: createdBatchIds } } });
      await authPrisma.coupon.deleteMany({ where: { batchId: { in: createdBatchIds } } });
      await authPrisma.couponBatch.deleteMany({ where: { id: { in: createdBatchIds } } });
    }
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
    if (previousConfig === null) {
      await authPrisma.couponDrawConfig.deleteMany({ where: { id: "global" } });
    } else if (previousConfig) {
      await authPrisma.couponDrawConfig.upsert({
        where: { id: "global" },
        create: { id: "global", ...previousConfig },
        update: previousConfig,
      });
    }
    if (userIds.length) {
      await authPrisma.cashierCommission.deleteMany({ where: { cashierId: { in: userIds } } });
      await authPrisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    }
    // Failed assertions must not leave purchases referencing test cashiers.
    await authPrisma.payment.deleteMany({ where: { purchase: { cashierId: { in: userIds } } } });
    await authPrisma.purchase.deleteMany({ where: { cashierId: { in: userIds } } });
    // Stores reference their administrator user, so remove test stores before users.
    if (storeIds.length) await authPrisma.store.deleteMany({ where: { id: { in: storeIds } } });
    if (userIds.length) {
      await authPrisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await authPrisma.$disconnect();
  });

  it("enforces configurable multi-winner global queue and equal prize split across stores", async () => {
    const first = await createStore("shared-a");
    const second = await createStore("shared-b");

    await expect(updateGlobalCouponDrawConfig({
      actorId: first.adminId, batchSize: 0, winnersPerBatch: 1,
    })).rejects.toThrow("COUPON_SHARED_DRAW_CONFIG_INVALID");
    await expect(updateGlobalCouponDrawConfig({
      actorId: first.adminId, batchSize: 1, winnersPerBatch: 2,
    })).rejects.toThrow("COUPON_SHARED_DRAW_CONFIG_INVALID");

    // Initialize the first group directly with the intended baseline snapshot.
    await updateGlobalCouponDrawConfig({
      actorId: first.adminId, batchSize: 200, winnersPerBatch: 2,
    });

    // Exercise the real Mercado Pago confirmation path against PostgreSQL.
    // Remove the isolated coupon and queue rows afterwards so the existing
    // 200-title global-queue assertions start from an empty queue.
    const pixSuffix = randomUUID();
    const pixPurchase = await authPrisma.purchase.create({
      data: {
        productCode: "PIX_PREMIO",
        status: "PENDING_PAYMENT",
        paymentMethod: "PIX",
        totalCents: 500,
        cashierId: first.cashierId,
        idempotencyKey: `it-pix-premio-purchase-${pixSuffix}`,
      },
    });
    const pixPayment = await authPrisma.payment.create({
      data: {
        purchaseId: pixPurchase.id,
        provider: "MERCADO_PAGO",
        providerPaymentId: `it-pix-premio-provider-${pixSuffix}`,
        idempotencyKey: `it-pix-premio-payment-${pixSuffix}`,
        amountCents: 500,
        status: "PENDING",
      },
    });

    try {
      const confirmations = await Promise.all([
        confirmPixPayment(authPrisma, {
          paymentId: pixPayment.id, providerStatus: "approved", providerStatusDetail: "accredited",
        }),
        confirmPixPayment(authPrisma, {
          paymentId: pixPayment.id, providerStatus: "approved", providerStatusDetail: "accredited",
        }),
      ]);
      expect(confirmations.map((result) => result.outcome).sort())
        .toEqual(["already_confirmed", "confirmed"]);
      const confirmedPurchase = await authPrisma.purchase.findUniqueOrThrow({
        where: { id: pixPurchase.id }, select: { status: true, receiptCode: true },
      });
      const confirmedPayment = await authPrisma.payment.findUniqueOrThrow({
        where: { id: pixPayment.id }, select: { status: true },
      });
      expect(confirmedPayment.status).toBe("CONFIRMED");
      expect(confirmedPurchase.status).toBe("CONFIRMED");
      expect(confirmedPurchase.receiptCode).toBeTruthy();
      const issuedCoupon = await authPrisma.coupon.findUniqueOrThrow({
        where: { publicCode: confirmedPurchase.receiptCode! },
        select: { id: true, batchId: true },
      });
      expect(await authPrisma.coupon.count({ where: { batchId: issuedCoupon.batchId } })).toBe(1);
      expect(await authPrisma.auditEvent.count({
        where: {
          action: "PIX_PREMIO_PAYMENT_CONFIRMED",
          entityType: "Purchase",
          entityId: pixPurchase.id,
        },
      })).toBe(1);
      expect(await authPrisma.cashierCommission.count({ where: { purchaseId: pixPurchase.id } })).toBe(1);

      await authPrisma.auditEvent.deleteMany({ where: { entityId: pixPurchase.id } });
      await authPrisma.coupon.delete({ where: { id: issuedCoupon.id } });
      await authPrisma.couponQueueState.deleteMany({ where: { id: "global" } });
      await authPrisma.couponBatch.delete({ where: { id: issuedCoupon.batchId } });
    } finally {
      await authPrisma.payment.deleteMany({ where: { id: pixPayment.id } });
      await authPrisma.cashierCommission.deleteMany({ where: { purchaseId: pixPurchase.id } });
      await authPrisma.purchase.deleteMany({ where: { id: pixPurchase.id } });
    }

    // Force a real database-side issuance failure after payment approval.
    // The cashier's store is blocked after checkout; the failed transaction
    // must leave both payment and purchase pending and create no coupon.
    const rollbackSuffix = randomUUID();
    const rollbackPurchase = await authPrisma.purchase.create({
      data: {
        productCode: "PIX_PREMIO",
        status: "PENDING_PAYMENT",
        paymentMethod: "PIX",
        totalCents: 500,
        cashierId: first.cashierId,
        idempotencyKey: `it-pix-premio-rollback-purchase-${rollbackSuffix}`,
      },
    });
    const rollbackPayment = await authPrisma.payment.create({
      data: {
        purchaseId: rollbackPurchase.id,
        provider: "MERCADO_PAGO",
        providerPaymentId: `it-pix-premio-rollback-provider-${rollbackSuffix}`,
        idempotencyKey: `it-pix-premio-rollback-payment-${rollbackSuffix}`,
        amountCents: 500,
        status: "PENDING",
      },
    });
    const couponsBeforeFailure = await authPrisma.coupon.count({ where: { storeId: first.store.id } });
    try {
      await authPrisma.store.update({ where: { id: first.store.id }, data: { status: "BLOCKED" } });
      await expect(confirmPixPayment(authPrisma, {
        paymentId: rollbackPayment.id,
        providerStatus: "approved",
        providerStatusDetail: "accredited",
      })).rejects.toThrow();
      const [stillPendingPayment, stillPendingPurchase, couponsAfterFailure] = await Promise.all([
        authPrisma.payment.findUniqueOrThrow({ where: { id: rollbackPayment.id }, select: { status: true } }),
        authPrisma.purchase.findUniqueOrThrow({ where: { id: rollbackPurchase.id }, select: { status: true, receiptCode: true } }),
        authPrisma.coupon.count({ where: { storeId: first.store.id } }),
      ]);
      expect(stillPendingPayment.status).toBe("PENDING");
      expect(stillPendingPurchase.status).toBe("PENDING_PAYMENT");
      expect(stillPendingPurchase.receiptCode).toBeNull();
      expect(couponsAfterFailure).toBe(couponsBeforeFailure);
    } finally {
      await authPrisma.store.update({ where: { id: first.store.id }, data: { status: "ACTIVE" } });
      await authPrisma.payment.deleteMany({ where: { id: rollbackPayment.id } });
      await authPrisma.cashierCommission.deleteMany({ where: { purchaseId: rollbackPurchase.id } });
      await authPrisma.purchase.deleteMany({ where: { id: rollbackPurchase.id } });
    }

    const results = [];
    // Start the active group with its original 200-title / 2-winner snapshot.
    results.push(await issue(first.cashierId, "fixed-0"));
    results.push(await issue(second.cashierId, "fixed-1"));
    // Changing the global rule while a group is open must not rewrite it.
    await updateGlobalCouponDrawConfig({ actorId: first.adminId, batchSize: 400, winnersPerBatch: 2 });
    const preserved = await currentGlobalBatch();
    expect(preserved.batch.batchSize).toBe(200);
    expect(preserved.batch.winnersPerBatch).toBe(2);
    // Finish the active group using its original snapshot.
    for (let offset = 2; offset < 200; offset += 5) {
      const wave = await Promise.all(Array.from({ length: Math.min(5, 200 - offset) }, (_, position) => {
        const index = offset + position;
        const origin = index % 2 === 0 ? first : second;
        return issue(origin.cashierId, `fixed-${index}`);
      }));
      results.push(...wave);
    }

    const drawnResults = results.filter((result) => result.batch?.status === "DRAWN");
    expect(drawnResults).toHaveLength(1);
    const drawn = drawnResults[0]!;
    expect(drawn.batch?.status).toBe("DRAWN");
    expect(drawn.batch?.batchSize).toBe(200);
    expect(drawn.batch?.winnersPerBatch).toBe(2);
    const members = await authPrisma.coupon.findMany({
      where: { batchId: drawn.batch!.id },
      select: { storeId: true, status: true, prizeAmountCents: true, commissionRateBasisPoints: true, platformFeeCents: true },
    });
    expect(members).toHaveLength(200);
    expect(new Set(members.map((member) => member.storeId))).toEqual(new Set([first.store.id, second.store.id]));
    expect(members.filter((member) => member.status === "WINNER")).toHaveLength(2);
    expect(members.filter((member) => member.status === "WINNER").map((member) => member.prizeAmountCents)).toEqual([25_000, 25_000]);
    expect(members.filter((member) => member.status === "WINNER").reduce((sum, member) => sum + (member.prizeAmountCents ?? 0), 0)).toBe(50_000);
    expect(members.every((member) => member.commissionRateBasisPoints === 2000)).toBe(true);
    expect(members.every((member) => member.platformFeeCents === 150)).toBe(true);

    const snapshot = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: drawn.batch!.id } });
    expect(snapshot.totalCommissionCents).toBe(100_000n);
    expect(snapshot.prizePoolCents).toBe(50_000n);
    expect(snapshot.platformShareCents).toBe(30_000n);
    expect(snapshot.bankReservedCents).toBe(20_000n);
    expect(snapshot.prizePerWinnerCents).toBe(25_000);
    expect(snapshot.prizeRuleVersion).toBe(3);

    const { queue, batch: next } = await currentGlobalBatch();
    expect(queue.currentBatchCount).toBe(0);
    expect(next.storeId).toBeNull();
    expect(next.batchSize).toBe(400);
    expect(next.winnersPerBatch).toBe(2);

    // Verify repair of a divergent queue counter changes no coupon membership.
    const firstRepairCoupon = await issue(first.cashierId, "reconcile-first");
    await issue(second.cashierId, "reconcile-second");
    const beforeRepair = await currentGlobalBatch();
    expect(beforeRepair.batch.id).toBe(firstRepairCoupon.batch?.id);
    expect(beforeRepair.queue.currentBatchCount).toBe(2);
    await authPrisma.couponQueueState.update({
      where: { id: "global" },
      data: { currentBatchCount: 1 },
    });

    await expect(issue(first.cashierId, "reconcile-blocked"))
      .rejects.toThrow("COUPON_QUEUE_COUNTER_DIVERGENCE");
    const reconciled = await reconcileGlobalCouponQueueCounter(first.adminId);
    expect(reconciled).toEqual({
      batchId: beforeRepair.batch.id,
      previousCount: 1,
      reconciledCount: 2,
    });
    expect(await authPrisma.coupon.count({ where: { batchId: beforeRepair.batch.id } })).toBe(2);
    expect(await authPrisma.auditEvent.count({
      where: {
        action: "COUPON_QUEUE_COUNTER_RECONCILED",
        entityId: beforeRepair.batch.id,
        actorId: first.adminId,
      },
    })).toBe(1);
    await issue(second.cashierId, "reconcile-after-repair");
    expect((await currentGlobalBatch()).queue.currentBatchCount).toBe(3);
  });
});