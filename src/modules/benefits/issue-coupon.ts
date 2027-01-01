import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma } from "@/lib/auth/session";

const MAX_INT = 2_147_483_647;
const PIX_PREMIO_MIN_WINNERS = 1;
const PIX_PREMIO_PLATFORM_BPS = 3000;
const PIX_PREMIO_CASHIER_BPS = 2000;
const PIX_PREMIO_PRIZE_BPS = 5000;
const PIX_PREMIO_RULE_VERSION = 4;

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

export function calculatePrizeAllocationCents(
  members: Array<{ purchaseAmountCents: number; platformFeeCents: number }>,
  winnersCount: number,
) {
  if (!Array.isArray(members) || members.length === 0 || !Number.isSafeInteger(winnersCount) || winnersCount < PIX_PREMIO_MIN_WINNERS) {
    throw new Error("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
  }
  const totalSalesCents = members.reduce((sum, member) => {
    if (!Number.isSafeInteger(member.purchaseAmountCents) || member.purchaseAmountCents < 100 ||
        !Number.isSafeInteger(member.platformFeeCents) || member.platformFeeCents < 0 || member.platformFeeCents > member.purchaseAmountCents) {
      throw new Error("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    }
    return sum + BigInt(member.purchaseAmountCents);
  }, 0n);
  const prizePoolCents = members.reduce((sum, member) => sum + (BigInt(member.purchaseAmountCents) * BigInt(PIX_PREMIO_PRIZE_BPS)) / 10_000n, 0n);
  const platformShareCents = members.reduce((sum, member) => sum + BigInt(member.platformFeeCents), 0n);
  // The residual is the seller's 20% share for seller-originated titles and zero for direct player titles.
  const bankReservedCents = totalSalesCents - prizePoolCents - platformShareCents;
  if (prizePoolCents < BigInt(winnersCount) || prizePoolCents > BigInt(MAX_INT)) throw new Error("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
  const prizePerWinnerCents = prizePoolCents / BigInt(winnersCount);
  const remainderCents = prizePoolCents % BigInt(winnersCount);
  return { totalCommissionCents: totalSalesCents, prizePoolCents, platformShareCents, bankReservedCents,
    prizePerWinnerCents: Number(prizePerWinnerCents), remainderCents: Number(remainderCents) };
}

export function resolveStoreCommissionRate(amountCents: number, _rateBasisPoints: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 100 || amountCents > MAX_INT) throw new Error("COUPON_PURCHASE_AMOUNT_INVALID");
  return PIX_PREMIO_CASHIER_BPS;
}

export function calculatePlatformFeeCents(amountCents: number, _rateBasisPoints: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 100 || amountCents > MAX_INT) throw new Error("COUPON_PURCHASE_AMOUNT_INVALID");
  return Number((BigInt(amountCents) * BigInt(PIX_PREMIO_PLATFORM_BPS)) / 10_000n);
}

/**
 * Issues into the single global draw queue. Store commission is snapshotted
 * per coupon, but batch membership and draw sequencing are global.
 */

const GLOBAL_QUEUE_STATE_ID = "global";
const GLOBAL_DRAW_CONFIG_ID = "global";

async function issueSharedCoupon(
  tx: Prisma.TransactionClient,
  input: { idempotencyKey: string; purchaseAmountCents: number; purchaseId?: string },
  actor: { id: string } | null,
  store: { id: string } | null,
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
  const activeRule = { batchSize: config.batchSize, winnersPerBatch: config.winnersPerBatch, version: config.version };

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
        batchSize: activeRule.batchSize,
        winnersPerBatch: activeRule.winnersPerBatch,
        ruleVersion: activeRule.version,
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
  if (!currentBatch || currentBatch.storeId !== null || currentBatch.status !== "OPEN") {
    throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
  }

  // The database membership count is authoritative; audit and block before any capacity check.
  const actualMemberCount = await tx.coupon.count({ where: { batchId: currentBatch.id } });
  if (actualMemberCount !== currentBatchCount) {
    await tx.auditEvent.create({ data: {
      actorId: actor?.id ?? null,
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
    throw new Error("COUPON_QUEUE_REQUIRES_DRAW_RECONCILIATION");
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
      purchaseId: input.purchaseId,
      storeId: store?.id ?? null,
      issuedById: actor?.id ?? null,
      batchId: currentBatch.id,
      numberInBatch: slotCount,
      purchaseAmountCents: input.purchaseAmountCents,
      commissionRateBasisPoints,
      platformFeeCents,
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
      select: { id: true, purchaseId: true, purchaseAmountCents: true, platformFeeCents: true },
    });
    if (members.length !== currentBatch.batchSize) throw new Error("COUPON_BATCH_COMPLETION_INVARIANT");
    const allocation = calculatePrizeAllocationCents(members, currentBatch.winnersPerBatch);
    const winners = chooseDistinct(members, currentBatch.winnersPerBatch);
    const winnerIds = winners.map((winner) => winner.id);
    const now = new Date();
    const deadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const marked = await tx.coupon.updateMany({
      where: { id: { in: winnerIds }, batchId: currentBatch.id, status: "ACTIVE" },
      data: { status: "WINNER", drawnAt: now, customerRedemptionDeadline: deadline },
    });
    if (marked.count !== currentBatch.winnersPerBatch) throw new Error("COUPON_BATCH_WINNER_INVARIANT");
    // Divide the full 50% prize pool equally in cents. Any indivisible cents
    // are assigned one each to the first winners in the random draw order.
    for (const [index, winner] of winners.entries()) {
      const amountCents = allocation.prizePerWinnerCents + (index < allocation.remainderCents ? 1 : 0);
      const savedWinner = await tx.coupon.update({
        where: { id: winner.id },
        data: { prizeAmountCents: amountCents },
        select: { id: true, purchaseId: true },
      });
      if (savedWinner.purchaseId) {
        const purchase = await tx.purchase.findUnique({
          where: { id: savedWinner.purchaseId },
          select: { id: true, playerId: true, productCode: true },
        });
        // Online Player purchases are wallet prizes, not bearer-title payouts.
        // Cashier-issued physical titles have no playerId and remain redeemable
        // by their legitimate bearer through the existing QR-code flow.
        if (purchase?.playerId) {
          await tx.ledgerEntry.createMany({
            data: [{
              userId: purchase.playerId,
              purchaseId: purchase.id,
              productCode: purchase.productCode,
              type: "PRIZE_CREDIT",
              amountCents,
              currency: "BRL",
              idempotencyKey: "pix-premio-player-prize-credit:" + winner.id,
              description: "Crédito automático de prêmio Pix Prêmio",
            }],
            skipDuplicates: true,
          });
          await tx.coupon.update({
            where: { id: winner.id },
            data: { status: "REDEEMED", redeemedAt: now },
          });
          await tx.userNotification.createMany({
            data: [{
              userId: purchase.playerId,
              category: "PRIZE_CREDIT",
              title: "Prêmio Pix Prêmio creditado",
              message: "Seu prêmio foi creditado automaticamente na carteira digital. Você já pode consultar o saldo e solicitar um saque.",
              idempotencyKey: "pix-premio-prize-notification:" + winner.id,
              metadata: { couponId: winner.id, purchaseId: purchase.id, amountCents },
            }],
            skipDuplicates: true,
          });
        }
      }
    }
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
  if (!Number.isSafeInteger(input.batchSize) || input.batchSize < 1 || input.batchSize > 100000 || (!Number.isSafeInteger(input.winnersPerBatch) || input.winnersPerBatch < 1 || input.winnersPerBatch > input.batchSize)) {
    throw new Error("COUPON_SHARED_DRAW_CONFIG_INVALID");
  }
  return authPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "CouponDrawConfig" WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID} FOR UPDATE`;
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
    let actualCount = 0;
    if (queue.currentBatchId) {
      const batch = await tx.couponBatch.findUnique({ where: { id: queue.currentBatchId } });
      if (!batch || batch.storeId !== null || batch.status !== "OPEN") throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
      actualCount = await tx.coupon.count({ where: { batchId: batch.id } });
      if (actualCount !== queue.currentBatchCount) throw new Error("COUPON_QUEUE_COUNTER_DIVERGENCE");
      if (actualCount >= batch.batchSize) throw new Error("COUPON_QUEUE_REQUIRES_DRAW_RECONCILIATION");

    } else {
      const first = await tx.couponBatch.create({ data: {
        storeId: null, sequenceNumber: queue.currentBatchSequence,
        batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch,
        ruleVersion: PIX_PREMIO_RULE_VERSION,
      } });
      await tx.couponQueueState.update({ where: { id: GLOBAL_QUEUE_STATE_ID }, data: {
        currentBatchId: first.id, currentBatchCount: 0, nextBatchSequence: queue.currentBatchSequence + 1,
      } });
    }
    const updated = await tx.couponDrawConfig.upsert({
      where: { id: GLOBAL_DRAW_CONFIG_ID },
      create: { id: GLOBAL_DRAW_CONFIG_ID, batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, version: PIX_PREMIO_RULE_VERSION, updatedById: input.actorId },
      update: { batchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, version: PIX_PREMIO_RULE_VERSION, updatedById: input.actorId },
    });
    await tx.auditEvent.create({ data: {
      actorId: input.actorId, action: "PIX_PREMIO_DRAW_CONFIG_UPDATED",
      entityType: "CouponDrawConfig", entityId: GLOBAL_DRAW_CONFIG_ID,
      metadata: { configuredNextBatchSize: input.batchSize, winnersPerBatch: input.winnersPerBatch, ruleVersion: PIX_PREMIO_RULE_VERSION, activeBatchMemberCount: actualCount, activeBatchPreserved: Boolean(queue.currentBatchId) },
    } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 15_000, timeout: 30_000 });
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


/**
 * Issues a paid Pix Premio title inside the caller's transaction. The payment
 * confirmation and the global queue insertion therefore commit or roll back
 * together. This deliberately does not catch errors or open a nested tx.
 */
export async function issueCouponInTransaction(
  tx: Prisma.TransactionClient,
  input: { issuedById?: string | null; idempotencyKey: string; purchaseAmountCents: number; purchaseId: string },
) {
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length < 16 || input.idempotencyKey.length > 200 ||
      !Number.isSafeInteger(input.purchaseAmountCents) || input.purchaseAmountCents < 100 || !input.purchaseId.trim()) {
    throw new Error("COUPON_ISSUE_INPUT_INVALID");
  }

  const purchase = await tx.purchase.findUnique({
    where: { id: input.purchaseId },
    select: { id: true, productCode: true, paymentMethod: true, totalCents: true, status: true, playerId: true, cashierId: true },
  });
  const isSellerSale = Boolean(purchase?.cashierId);
  const isSellerCashSale = isSellerSale && purchase?.paymentMethod === "CASH" && purchase.status === "CONFIRMED";
  const isPendingPixSale = purchase?.paymentMethod === "PIX" && purchase.status === "PENDING_PAYMENT";
  if (!purchase || purchase.productCode !== "PIX_PREMIO" || (!isPendingPixSale && !isSellerCashSale) ||
      purchase.totalCents !== input.purchaseAmountCents || Boolean(purchase.playerId) === Boolean(purchase.cashierId)) {
    throw new Error("COUPON_PURCHASE_NOT_ELIGIBLE");
  }


  if (isSellerSale !== Boolean(input.issuedById) || (input.issuedById && input.issuedById !== purchase.cashierId)) {
    throw new Error("COUPON_ISSUER_FORBIDDEN");
  }
  const existing = await tx.coupon.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) {
    if (existing.purchaseId !== purchase.id || existing.issuedById !== (input.issuedById ?? null)) {
      throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
    }
    const batch = await tx.couponBatch.findUnique({ where: { id: existing.batchId } });
    return { coupon: existing, batch, replayed: true };
  }

  let actor: { id: string } | null = null;
  let store: { id: string } | null = null;
  let commissionRateBasisPoints = 0;
  let platformFeeCents = Number((BigInt(input.purchaseAmountCents) * 5000n) / 10_000n);

  if (isSellerSale && purchase.cashierId) {
    const cashierId = purchase.cashierId;
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${cashierId} AND "role" = 'CASHIER' FOR UPDATE`;
    const seller = await tx.user.findUnique({
      where: { id: cashierId },
      select: { id: true, role: true, status: true, storeId: true },
    });
    if (!seller || seller.status !== "ACTIVE" || seller.role !== "CASHIER" || !seller.storeId) {
      throw new Error("COUPON_ISSUER_FORBIDDEN");
    }
    const pendingRemittance = await tx.cashierRemittanceCharge.findFirst({
      where: { cashierId: seller.id, status: "PENDING" }, select: { id: true },
    });
    if (pendingRemittance) throw new Error("CASHIER_FINANCIAL_BLOCKED");
    await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${seller.storeId} FOR UPDATE`;
    const activeStore = await tx.store.findUnique({
      where: { id: seller.storeId },
      select: { id: true, status: true, couponLimit: true },
    });
    if (!activeStore || activeStore.status !== "ACTIVE") throw new Error("COUPON_STORE_INACTIVE");
    actor = { id: seller.id };
    store = { id: activeStore.id };
    commissionRateBasisPoints = PIX_PREMIO_CASHIER_BPS;
    platformFeeCents = calculatePlatformFeeCents(input.purchaseAmountCents, PIX_PREMIO_CASHIER_BPS);
    const reserved = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "Store" SET "outstandingCouponCount" = "outstandingCouponCount" + 1
      WHERE "id" = ${activeStore.id} AND "status" = 'ACTIVE'
        AND "outstandingCouponCount" < "couponLimit"
      RETURNING "id"
    `;
    if (reserved.length !== 1) throw new Error("COUPON_STORE_BILLING_LIMIT_REACHED");
  }

  return issueSharedCoupon(tx, input, actor, store, commissionRateBasisPoints, platformFeeCents);
}

export async function issueCoupon(input: {
  issuedById: string;
  idempotencyKey: string;
  purchaseAmountCents: number;
}) {
  if (!input.issuedById.trim()
    || input.idempotencyKey.length < 16
    || input.idempotencyKey.length > 200
    || !Number.isSafeInteger(input.purchaseAmountCents)
    || input.purchaseAmountCents < 100
    || input.purchaseAmountCents > MAX_INT) {
    throw new Error("COUPON_ISSUE_INPUT_INVALID");
  }

  try {
    return await authPrisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: input.issuedById },
        select: { id: true, role: true, status: true, storeId: true },
      });
      if (!actor || actor.status !== "ACTIVE" || actor.role !== "CASHIER" || !actor.storeId) {
        throw new Error("COUPON_ISSUER_FORBIDDEN");
      }

      // A pending consolidated remittance blocks the cashier login for both
      // products. Keep the same lock order used by cashier purchase creation.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${actor.id} AND "role" = 'CASHIER' FOR UPDATE`;
      const pendingRemittance = await tx.cashierRemittanceCharge.findFirst({
        where: { cashierId: actor.id, status: "PENDING" },
        select: { id: true },
      });
      if (pendingRemittance) throw new Error("CASHIER_FINANCIAL_BLOCKED");

      // Serialize this store only before reading its mutable rules. Other stores remain independent.
      await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${actor.storeId} FOR UPDATE`;
      const store = await tx.store.findUnique({
        where: { id: actor.storeId },
        select: {
          id: true,
          status: true,
          couponDrawMode: true,
          commissionRateBasisPoints: true,
          couponLimit: true,
          couponBatchSize: true,
          couponWinnersPerBatch: true,
          couponDrawRuleVersion: true,
        },
      });
      if (!store || store.status !== "ACTIVE") throw new Error("COUPON_STORE_INACTIVE");
      const existing = await tx.coupon.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) {
        if (existing.storeId !== store.id || existing.issuedById !== actor.id) {
          throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
        }
        const batch = await tx.couponBatch.findUnique({ where: { id: existing.batchId } });
        return { coupon: existing, batch, replayed: true };
      }

      const commissionRateBasisPoints = resolveStoreCommissionRate(
        input.purchaseAmountCents,
        PIX_PREMIO_CASHIER_BPS,
      );
      const platformFeeCents = calculatePlatformFeeCents(input.purchaseAmountCents, commissionRateBasisPoints);
      if (platformFeeCents > 0) {
        // Enforce the cap in the database statement itself. Comparing the two
        // columns avoids relying on a previously-read limit/counter snapshot and
        // makes concurrent terminal reservations atomic under PostgreSQL.
        const reserved = await tx.$queryRaw<Array<{ id: string }>>`
          UPDATE "Store"
          SET "outstandingCouponCount" = "outstandingCouponCount" + 1
          WHERE "id" = ${store.id}
            AND "status" = 'ACTIVE'
            AND "outstandingCouponCount" < "couponLimit"
          RETURNING "id"
        `;
        if (reserved.length !== 1) throw new Error("COUPON_STORE_BILLING_LIMIT_REACHED");
      }

      const raced = await tx.coupon.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (raced) {
        if (raced.storeId !== store.id || raced.issuedById !== actor.id) {
          throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
        }
        if (platformFeeCents > 0) {
          const released = await tx.store.updateMany({
            where: { id: store.id, outstandingCouponCount: { gte: 1 } },
            data: { outstandingCouponCount: { decrement: 1 } },
          });
          if (released.count !== 1) throw new Error("COUPON_STORE_COUNTER_INVARIANT");
        }
        const batch = await tx.couponBatch.findUnique({ where: { id: raced.batchId } });
        return { coupon: raced, batch, replayed: true };
      }

      // All stores join one continuous global draw queue; store-level modes are legacy metadata.
      return await issueSharedCoupon(tx, input, actor, store, commissionRateBasisPoints, platformFeeCents);

    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("COUPON_QUEUE_COUNTER_DIVERGENCE:")) {
      const [, batchId, expected, actual] = error.message.split(":");
      await authPrisma.auditEvent.create({ data: {
        action: "COUPON_QUEUE_COUNTER_DIVERGENCE", entityType: "CouponBatch", entityId: batchId,
        metadata: { queueCounter: Number(expected), databaseMemberCount: Number(actual), source: "coupon-issuance" },
      } });
      throw new Error("COUPON_QUEUE_COUNTER_DIVERGENCE");
    }
    const existing = await authPrisma.coupon.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      if (existing.issuedById !== input.issuedById) {
        throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
      }
      const batch = await authPrisma.couponBatch.findUnique({ where: { id: existing.batchId } });
      return { coupon: existing, batch, replayed: true };
    }
    throw error;
  }
}
