import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma } from "@/lib/auth/session";

const MAX_INT = 2_147_483_647;

function makePublicCode() {
  return randomBytes(18).toString("base64url");
}

export function chooseDistinct<T>(items: T[], count: number): T[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > items.length) {
    throw new Error("COUPON_DRAW_WINNER_COUNT_INVALID");
  }
  const pool = [...items];
  for (let index = 0; index < count; index += 1) {
    const selected = index + randomInt(pool.length - index);
    [pool[index], pool[selected]] = [pool[selected]!, pool[index]!];
  }
  return pool.slice(0, count);
}

export function calculatePrizeAllocationCents(totalGrossCents: bigint, winnersCount: number) {
  if (typeof totalGrossCents !== "bigint" || totalGrossCents <= 0n
    || !Number.isSafeInteger(winnersCount) || winnersCount !== 1) {
    throw new Error("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
  }
  const prizePoolCents = (totalGrossCents * 5_000n) / 10_000n;
  const platformShareCents = (totalGrossCents * 3_000n) / 10_000n;
  const totalCommissionCents = totalGrossCents - prizePoolCents - platformShareCents;
  const bankReservedCents = 0n;
  const prizePerWinner = prizePoolCents;
  if (prizePerWinner < 1n || prizePerWinner > BigInt(MAX_INT)
    || totalCommissionCents < 0n || platformShareCents < 0n) {
    throw new Error("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
  }
  return { totalGrossCents, totalCommissionCents, prizePoolCents, platformShareCents, bankReservedCents, prizePerWinnerCents: Number(prizePerWinner) };
}

export function resolveStoreCommissionRate(amountCents: number, rateBasisPoints: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 100
    || !Number.isSafeInteger(rateBasisPoints) || rateBasisPoints < 1 || rateBasisPoints > 10000) {
    throw new Error("COUPON_STORE_COMMISSION_NOT_CONFIGURED");
  }
  return rateBasisPoints;
}

export function calculatePlatformFeeCents(amountCents: number, rateBasisPoints: number) {
  const numerator = BigInt(amountCents) * BigInt(rateBasisPoints);
  const fee = (numerator + 5_000n) / 10_000n;
  if (fee > BigInt(MAX_INT)) throw new Error("COUPON_PLATFORM_FEE_OUT_OF_RANGE");
  return Number(fee);
}

/**
 * Issues into the single global draw queue. Store commission is snapshotted
 * per coupon, but batch membership and draw sequencing are global.
 */

const GLOBAL_QUEUE_STATE_ID = "global";
const GLOBAL_DRAW_CONFIG_ID = "global";

async function issueSharedCoupon(
  tx: Prisma.TransactionClient,
  input: { idempotencyKey: string; purchaseAmountCents: number; purchaseId: string },
  actor: { id: string },
  store: { id: string },
  commissionRateBasisPoints: number,
  platformFeeCents: number,
) {
  const configs = await tx.$queryRaw<Array<{ batchSize: number; winnersPerBatch: number; version: number }>>`
    SELECT "batchSize", "winnersPerBatch", "version"
    FROM "CouponDrawConfig"
    WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID}
    FOR SHARE
  `;
  const config = configs[0];
  if (!config) throw new Error("COUPON_SHARED_DRAW_CONFIG_UNAVAILABLE");
  if (config.batchSize !== 200 || config.winnersPerBatch !== 1) throw new Error("COUPON_SHARED_DRAW_CONFIG_INVALID");

  await tx.$executeRaw`
    INSERT INTO "CouponQueueState"
      ("id", "storeId", "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence", "updatedAt")
    VALUES (${GLOBAL_QUEUE_STATE_ID}, NULL, NULL, 1, 0, 1, NOW())
    ON CONFLICT ("id") DO NOTHING
  `;
  const queues = await tx.$queryRaw<Array<{
    currentBatchId: string | null;
    currentBatchSequence: number;
    currentBatchCount: number;
    nextBatchSequence: number;
  }>>`
    SELECT "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence"
    FROM "CouponQueueState"
    WHERE "id" = ${GLOBAL_QUEUE_STATE_ID}
    FOR UPDATE
  `;
  const queue = queues[0];
  if (!queue) throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");

  let currentBatchId = queue.currentBatchId;
  const currentBatchSequence = queue.currentBatchSequence;
  let currentBatchCount = queue.currentBatchCount;
  let nextBatchSequence = queue.nextBatchSequence;
  if (!currentBatchId) {
    const firstBatch = await tx.couponBatch.create({
      data: {
        storeId: null,
        sequenceNumber: currentBatchSequence,
        batchSize: config.batchSize,
        winnersPerBatch: config.winnersPerBatch,
        ruleVersion: config.version,
      },
    });
    currentBatchId = firstBatch.id;
    currentBatchCount = 0;
    nextBatchSequence = currentBatchSequence + 1;
    await tx.couponQueueState.update({
      where: { id: GLOBAL_QUEUE_STATE_ID },
      data: {
        currentBatchId,
        currentBatchSequence,
        currentBatchCount: 0,
        nextBatchSequence,
      },
    });
  }

  const currentBatch = await tx.couponBatch.findUnique({
    where: { id: currentBatchId },
    select: { id: true, storeId: true, sequenceNumber: true, batchSize: true, winnersPerBatch: true, ruleVersion: true, status: true },
  });
  if (!currentBatch || currentBatch.storeId !== null || currentBatch.status !== "OPEN"
    || currentBatch.batchSize !== 200 || currentBatch.winnersPerBatch !== 1) {
    throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
  }

  // The database membership count is authoritative; audit and block before any capacity check.
  const actualMemberCount = await tx.coupon.count({ where: { batchId: currentBatch.id } });
  if (actualMemberCount !== currentBatchCount) {
    await tx.auditEvent.create({ data: {
      actorId: actor.id,
      action: "COUPON_QUEUE_COUNTER_DIVERGENCE",
      entityType: "CouponBatch",
      entityId: currentBatch.id,
      metadata: {
        queueCounter: currentBatchCount,
        databaseMemberCount: actualMemberCount,
        source: "coupon-issuance",
      },
    } });
    throw new Error(`COUPON_QUEUE_COUNTER_DIVERGENCE:${currentBatch.id}:${currentBatchCount}:${actualMemberCount}`);
  }
  if (actualMemberCount >= currentBatch.batchSize) {
    throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
  }

  const slotCount = actualMemberCount + 1;
  await tx.couponQueueState.update({
    where: { id: GLOBAL_QUEUE_STATE_ID },
    data: { currentBatchCount: slotCount },
  });
  const coupon = await tx.coupon.create({
    data: {
      publicCode: makePublicCode(),
      idempotencyKey: input.idempotencyKey,
      storeId: store.id,
      issuedById: actor.id,
      batchId: currentBatch.id,
      purchaseId: input.purchaseId,
      purchaseAmountCents: input.purchaseAmountCents,
      commissionRateBasisPoints,
      platformFeeCents,
      prizeContributionCents: 250,
    },
  });

  let savedCoupon = coupon;
  let batch: {
    id: string;
    sequenceNumber: number;
    status: "OPEN" | "DRAWN";
    completedAt: Date | null;
    batchSize: number;
    winnersPerBatch: number;
    ruleVersion: number;
    prizePerWinnerCents: number | null;
  };

  if (slotCount === currentBatch.batchSize) {
    const members = await tx.coupon.findMany({
      where: { batchId: currentBatch.id },
      select: {
        id: true, purchaseAmountCents: true, commissionRateBasisPoints: true,
        platformFeeCents: true, prizeContributionCents: true,
      },
    });
    if (members.length !== 200 || members.some((member) => member.purchaseAmountCents !== 500
      || member.commissionRateBasisPoints !== 2000 || member.platformFeeCents !== 150
      || member.prizeContributionCents !== 250)) {
      throw new Error("COUPON_BATCH_DISTRIBUTION_SNAPSHOT_INVALID");
    }
    const allocation = calculatePrizeAllocationCents(
      members.reduce((sum, member) => sum + BigInt(member.purchaseAmountCents), 0n),
      1,
    );
    const savedPrize = members.reduce((sum, member) => sum + BigInt(member.prizeContributionCents ?? 0), 0n);
    const savedPlatform = members.reduce((sum, member) => sum + BigInt(member.platformFeeCents), 0n);
    const savedCommission = members.reduce((sum, member) => sum + (BigInt(member.purchaseAmountCents) * BigInt(member.commissionRateBasisPoints) / 10_000n), 0n);
    if (savedPrize !== allocation.prizePoolCents || savedPlatform !== allocation.platformShareCents
      || savedCommission !== allocation.totalCommissionCents) {
      throw new Error("COUPON_BATCH_DISTRIBUTION_TOTAL_MISMATCH");
    }
    const winners = chooseDistinct(members, currentBatch.winnersPerBatch);
    const winnerIds = winners.map((winner) => winner.id);
    const now = new Date();
    const deadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const marked = await tx.coupon.updateMany({
      where: { id: { in: winnerIds }, batchId: currentBatch.id, status: "ACTIVE" },
      data: { status: "WINNER", drawnAt: now, customerRedemptionDeadline: deadline },
    });
    if (marked.count !== currentBatch.winnersPerBatch) throw new Error("COUPON_BATCH_WINNER_INVARIANT");
    if (winnerIds.includes(coupon.id)) savedCoupon = await tx.coupon.findUniqueOrThrow({ where: { id: coupon.id } });

    const drawnBatch = await tx.couponBatch.update({
      where: { id: currentBatch.id },
      data: {
        status: "DRAWN", completedAt: now,
        totalCommissionCents: allocation.totalCommissionCents,
        prizePoolCents: allocation.prizePoolCents,
        platformShareCents: allocation.platformShareCents,
        bankReservedCents: allocation.bankReservedCents,
        prizePerWinnerCents: allocation.prizePerWinnerCents,
        prizeRuleVersion: 3,
      },
    });
    const latestConfigs = await tx.$queryRaw<Array<{ batchSize: number; winnersPerBatch: number; version: number }>>`
      SELECT "batchSize", "winnersPerBatch", "version"
      FROM "CouponDrawConfig"
      WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID}
      FOR SHARE
    `;
    const nextRule = latestConfigs[0];
    if (!nextRule) throw new Error("COUPON_SHARED_DRAW_CONFIG_UNAVAILABLE");
    const nextBatch = await tx.couponBatch.create({
      data: {
        storeId: null,
        sequenceNumber: nextBatchSequence,
        batchSize: nextRule.batchSize,
        winnersPerBatch: nextRule.winnersPerBatch,
        ruleVersion: nextRule.version,
      },
    });
    await tx.couponQueueState.update({
      where: { id: GLOBAL_QUEUE_STATE_ID },
      data: {
        currentBatchId: nextBatch.id,
        currentBatchSequence: nextBatch.sequenceNumber,
        currentBatchCount: 0,
        nextBatchSequence: { increment: 1 },
      },
    });
    batch = {
      id: drawnBatch.id,
      sequenceNumber: drawnBatch.sequenceNumber,
      status: "DRAWN",
      completedAt: drawnBatch.completedAt,
      batchSize: currentBatch.batchSize,
      winnersPerBatch: currentBatch.winnersPerBatch,
      ruleVersion: currentBatch.ruleVersion,
      prizePerWinnerCents: allocation.prizePerWinnerCents,
    };
  } else {
    batch = {
      id: currentBatch.id,
      sequenceNumber: currentBatch.sequenceNumber,
      status: "OPEN",
      completedAt: null,
      batchSize: currentBatch.batchSize,
      winnersPerBatch: currentBatch.winnersPerBatch,
      ruleVersion: currentBatch.ruleVersion,
      prizePerWinnerCents: null,
    };
  }

  return { coupon: savedCoupon, batch, replayed: false };
}


export async function updateGlobalCouponDrawConfig(input: {
  batchSize: number;
  winnersPerBatch: number;
  actorId: string;
}) {
  if (input.batchSize !== 200 || input.winnersPerBatch !== 1) {
    throw new Error("COUPON_SHARED_DRAW_CONFIG_FIXED");
  }

  const result = await authPrisma.$transaction(async (tx) => {
    // All issuers and config changes lock config before the single global queue.
    const configs = await tx.$queryRaw<Array<{ batchSize: number; winnersPerBatch: number; version: number }>>`
      SELECT "batchSize", "winnersPerBatch", "version"
      FROM "CouponDrawConfig" WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID} FOR UPDATE
    `;
    const previous = configs[0];

    await tx.$executeRaw`
      INSERT INTO "CouponQueueState"
        ("id", "storeId", "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence", "updatedAt")
      VALUES (${GLOBAL_QUEUE_STATE_ID}, NULL, NULL, 1, 0, 1, NOW())
      ON CONFLICT ("id") DO NOTHING
    `;
    const queues = await tx.$queryRaw<Array<{
      currentBatchId: string | null; currentBatchSequence: number; currentBatchCount: number; nextBatchSequence: number;
    }>>`
      SELECT "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence"
      FROM "CouponQueueState" WHERE "id" = ${GLOBAL_QUEUE_STATE_ID} FOR UPDATE
    `;
    const queue = queues[0];
    if (!queue) throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");

    let batch: { id: string; status: string; storeId: string | null } | null = null;
    let actualCount = 0;
    if (queue.currentBatchId) {
      batch = await tx.couponBatch.findUnique({
        where: { id: queue.currentBatchId },
        select: { id: true, status: true, storeId: true },
      });
      if (!batch || batch.storeId !== null || batch.status !== "OPEN") throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
      actualCount = await tx.coupon.count({ where: { batchId: batch.id } });
      if (actualCount > 0) {
        const legacyCount = await tx.coupon.count({
          where: {
            batchId: batch.id,
            OR: [
              { purchaseId: null }, { purchaseAmountCents: { not: 500 } },
              { commissionRateBasisPoints: { not: 2000 } }, { platformFeeCents: { not: 150 } },
              { prizeContributionCents: null }, { prizeContributionCents: { not: 250 } },
            ],
          },
        });
        if (legacyCount > 0) throw new Error("COUPON_BATCH_LEGACY_RULES_NEED_DRAIN");
      }
      if (actualCount !== queue.currentBatchCount) {
        await tx.auditEvent.create({ data: {
          actorId: input.actorId, action: "COUPON_QUEUE_COUNTER_DIVERGENCE",
          entityType: "CouponBatch", entityId: batch.id,
          metadata: { queueCounter: queue.currentBatchCount, databaseMemberCount: actualCount, source: "draw-config-update" },
        } });
        return { divergence: true as const, config: previous ?? null };
      }
    }

    const nextVersion = (previous?.version ?? 0) + 1;
    const updated = await tx.couponDrawConfig.upsert({
      where: { id: GLOBAL_DRAW_CONFIG_ID },
      create: { id: GLOBAL_DRAW_CONFIG_ID, batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, version: nextVersion, updatedById: input.actorId },
      update: { batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, version: nextVersion, updatedById: input.actorId },
    });

    if (!batch) {
      const first = await tx.couponBatch.create({ data: {
        storeId: null, sequenceNumber: queue.currentBatchSequence,
        batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, ruleVersion: updated.version,
      } });
      await tx.couponQueueState.update({ where: { id: GLOBAL_QUEUE_STATE_ID }, data: {
        currentBatchId: first.id, currentBatchCount: 0, nextBatchSequence: queue.currentBatchSequence + 1,
      } });
    } else if (actualCount >= input.batchSize) {
      const members = await tx.coupon.findMany({
        where: { batchId: batch.id },
        select: {
          id: true, purchaseAmountCents: true, commissionRateBasisPoints: true,
          platformFeeCents: true, prizeContributionCents: true,
        },
      });
      if (members.length !== 200 || members.some((member) => member.purchaseAmountCents !== 500
        || member.commissionRateBasisPoints !== 2000 || member.platformFeeCents !== 150
        || member.prizeContributionCents !== 250)) {
        throw new Error("COUPON_BATCH_DISTRIBUTION_SNAPSHOT_INVALID");
      }
      const allocation = calculatePrizeAllocationCents(
        members.reduce((sum, member) => sum + BigInt(member.purchaseAmountCents), 0n),
        1,
      );
      const savedPrize = members.reduce((sum, member) => sum + BigInt(member.prizeContributionCents ?? 0), 0n);
      const savedPlatform = members.reduce((sum, member) => sum + BigInt(member.platformFeeCents), 0n);
      const savedCommission = members.reduce((sum, member) => sum + (BigInt(member.purchaseAmountCents) * BigInt(member.commissionRateBasisPoints) / 10_000n), 0n);
      if (savedPrize !== allocation.prizePoolCents || savedPlatform !== allocation.platformShareCents
        || savedCommission !== allocation.totalCommissionCents) {
        throw new Error("COUPON_BATCH_DISTRIBUTION_TOTAL_MISMATCH");
      }
      const winnerIds = chooseDistinct(members, input.winnersPerBatch).map((member) => member.id);
      const now = new Date();
      const deadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const marked = await tx.coupon.updateMany({
        where: { id: { in: winnerIds }, batchId: batch.id, status: "ACTIVE" },
        data: { status: "WINNER", drawnAt: now, customerRedemptionDeadline: deadline },
      });
      if (marked.count !== input.winnersPerBatch) throw new Error("COUPON_BATCH_WINNER_INVARIANT");
      await tx.couponBatch.update({ where: { id: batch.id }, data: {
        status: "DRAWN", completedAt: now, batchSize: actualCount,
        winnersPerBatch: input.winnersPerBatch, ruleVersion: updated.version,
        totalCommissionCents: allocation.totalCommissionCents, prizePoolCents: allocation.prizePoolCents,
        platformShareCents: allocation.platformShareCents, bankReservedCents: allocation.bankReservedCents,
        prizePerWinnerCents: allocation.prizePerWinnerCents, prizeRuleVersion: 3,
      } });
      const next = await tx.couponBatch.create({ data: {
        storeId: null, sequenceNumber: queue.nextBatchSequence,
        batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, ruleVersion: updated.version,
      } });
      await tx.couponQueueState.update({ where: { id: GLOBAL_QUEUE_STATE_ID }, data: {
        currentBatchId: next.id, currentBatchSequence: next.sequenceNumber,
        currentBatchCount: 0, nextBatchSequence: { increment: 1 },
      } });
    } else {
      await tx.couponBatch.update({ where: { id: batch.id }, data: {
        batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, ruleVersion: updated.version,
      } });
    }

    await tx.auditEvent.create({ data: {
      actorId: input.actorId, action: "SHARED_COUPON_DRAW_CONFIG_UPDATED",
      entityType: "CouponDrawConfig", entityId: GLOBAL_DRAW_CONFIG_ID,
      metadata: {
        batchSizeBefore: previous?.batchSize ?? null, batchSizeAfter: updated.batchSize,
        winnersPerBatchBefore: previous?.winnersPerBatch ?? null, winnersPerBatchAfter: updated.winnersPerBatch,
        version: updated.version, activeBatchMemberCount: actualCount,
      },
    } });
    return { divergence: false as const, config: updated };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 });

  if (result.divergence) throw new Error("COUPON_QUEUE_COUNTER_DIVERGENCE");
  return result.config;
}

/**
 * Reconciles only the global queue counter to the actual membership count.
 * It never moves or deletes coupons and refuses a full batch so that a draw
 * cannot be bypassed by a counter repair.
 */
export async function reconcileGlobalCouponQueueCounter(actorId: string) {
  return authPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "CouponDrawConfig" WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID} FOR SHARE`;
    const queues = await tx.$queryRaw<Array<{
      currentBatchId: string | null; currentBatchCount: number;
    }>>`
      SELECT "currentBatchId", "currentBatchCount"
      FROM "CouponQueueState" WHERE "id" = ${GLOBAL_QUEUE_STATE_ID} FOR UPDATE
    `;
    const queue = queues[0];
    if (!queue?.currentBatchId) throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
    const batch = await tx.couponBatch.findUnique({
      where: { id: queue.currentBatchId },
      select: { id: true, storeId: true, status: true, batchSize: true },
    });
    if (!batch || batch.storeId !== null || batch.status !== "OPEN") {
      throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
    }
    const actualCount = await tx.coupon.count({ where: { batchId: batch.id } });
    if (actualCount >= batch.batchSize) throw new Error("COUPON_QUEUE_RECONCILIATION_REQUIRES_DRAW");
    await tx.couponQueueState.update({
      where: { id: GLOBAL_QUEUE_STATE_ID },
      data: { currentBatchCount: actualCount },
    });
    await tx.auditEvent.create({ data: {
      actorId,
      action: "COUPON_QUEUE_COUNTER_RECONCILED",
      entityType: "CouponBatch",
      entityId: batch.id,
      metadata: {
        previousQueueCounter: queue.currentBatchCount,
        databaseMemberCount: actualCount,
        couponsMoved: 0,
        couponsDeleted: 0,
      },
    } });
    return { batchId: batch.id, previousCount: queue.currentBatchCount, reconciledCount: actualCount };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 });
}

async function issueConfirmedCouponPurchase(tx: Prisma.TransactionClient, purchaseId: string) {
  const purchase = await tx.purchase.findUnique({
    where: { id: purchaseId },
    select: {
      id: true, productCode: true, status: true, paymentMethod: true, totalCents: true,
      idempotencyKey: true, cashierId: true, confirmedAt: true,
      payment: { select: { status: true, provider: true } },
    },
  });
  if (!purchase || purchase.productCode !== "PIX_PREMIO" || purchase.status !== "CONFIRMED"
    || purchase.totalCents !== 500 || !purchase.cashierId
    || (purchase.paymentMethod !== "PIX" && purchase.paymentMethod !== "CASH")
    || (purchase.paymentMethod === "PIX" && (purchase.payment?.status !== "CONFIRMED" || purchase.payment.provider !== "MERCADO_PAGO"))
    || (purchase.paymentMethod === "CASH" && !purchase.confirmedAt)) {
    throw new Error("COUPON_PURCHASE_NOT_CONFIRMED");
  }

  const actor = await tx.user.findUnique({
    where: { id: purchase.cashierId },
    select: { id: true, role: true, status: true, storeId: true },
  });
  if (!actor || actor.status !== "ACTIVE" || actor.role !== "CASHIER" || !actor.storeId) {
    throw new Error("COUPON_ISSUER_FORBIDDEN");
  }

  await tx.$queryRaw\`SELECT "id" FROM "Store" WHERE "id" = \${actor.storeId} FOR UPDATE\`;
  const store = await tx.store.findUnique({
    where: { id: actor.storeId },
    select: { id: true, status: true },
  });
  if (!store || store.status !== "ACTIVE") throw new Error("COUPON_STORE_INACTIVE");

  const existing = await tx.coupon.findUnique({ where: { purchaseId: purchase.id } });
  if (existing) {
    const batch = await tx.couponBatch.findUnique({ where: { id: existing.batchId } });
    return { coupon: existing, batch, replayed: true };
  }

  return issueSharedCoupon(
    tx,
    { idempotencyKey: purchase.idempotencyKey, purchaseAmountCents: 500, purchaseId: purchase.id },
    actor,
    store,
    2000,
    150,
  );
}

export async function issueCouponForConfirmedPurchase(tx: Prisma.TransactionClient, purchaseId: string) {
  return issueConfirmedCouponPurchase(tx, purchaseId);
}

export async function issueCoupon(input: {
  issuedById: string;
  idempotencyKey: string;
  purchaseAmountCents: number;
  purchaseId: string;
}) {
  if (!input.issuedById.trim() || !input.purchaseId.trim()
    || input.idempotencyKey.length < 16 || input.idempotencyKey.length > 200
    || input.purchaseAmountCents !== 500) {
    throw new Error("COUPON_ISSUE_INPUT_INVALID");
  }
  return authPrisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.findUnique({
      where: { id: input.purchaseId },
      select: { cashierId: true, idempotencyKey: true, totalCents: true },
    });
    if (!purchase || purchase.cashierId !== input.issuedById
      || purchase.idempotencyKey !== input.idempotencyKey || purchase.totalCents !== 500) {
      throw new Error("COUPON_PURCHASE_MISMATCH");
    }
    return issueConfirmedCouponPurchase(tx, input.purchaseId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 });
}
