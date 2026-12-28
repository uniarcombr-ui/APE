import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma } from "@/lib/auth/session";
import { closeRound } from "@/modules/rounds/close-round";
import { openRound } from "@/modules/rounds/open-round";
import { drawRoundResults } from "@/modules/rounds/draw-round-results";
import { settleNumericRoundPrizes } from "@/modules/rounds/settle-numeric-round-prizes";
import { reconcilePixPaymentFromProvider } from "@/modules/payments/reconcile-pix-payment";
import { allocatePaidPurchases } from "@/modules/purchases/allocate-paid-purchases";
import { processDueSuperSenaCashierClosures, processSuperSenaRemittanceCharges } from "@/modules/automatic-cashier-settlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TIME_ZONE = "Etc/GMT+3"; // Fixed UTC-03:00, as specified in docs/SUPER_SENA.md
const ROUND_INTERVAL_MS = 15 * 60_000;
const MINUTE_MS = 60_000;
const MAX_FUTURE_ROUNDS = 96;

function safeSecretMatch(actual: string | null, expected: string): boolean {
  if (!actual) return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(`Bearer ${expected}`);
  return left.length === right.length && timingSafeEqual(left, right);
}

function brasiliaParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function wallTimeToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = target + 3 * 60 * MINUTE_MS;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = brasiliaParts(new Date(candidate));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second));
    candidate += target - represented;
  }
  return new Date(candidate);
}

function resultSlots(from: Date, through: Date): Date[] {
  const slots: Date[] = [];
  const local = brasiliaParts(from);
  const firstQuarterHour = Math.floor(Number(local.minute) / 15) * 15;
  let cursor = wallTimeToUtc(
    Number(local.year), Number(local.month), Number(local.day),
    Number(local.hour), firstQuarterHour,
  );
  // Skip result instants already reached. A slot whose cutoff is exactly now
  // remains eligible so the scheduler can create and close it consistently.
  while (cursor.getTime() <= from.getTime()) {
    cursor = new Date(cursor.getTime() + ROUND_INTERVAL_MS);
  }
  while (cursor.getTime() <= through.getTime()) {
    if (cursor.getTime() - MINUTE_MS >= from.getTime()) slots.push(new Date(cursor));
    cursor = new Date(cursor.getTime() + ROUND_INTERVAL_MS);
  }
  return slots;
}
function roundCode(date: Date): string {
  const parts = brasiliaParts(date);
  return `SQ-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}`;
}

/**
 * Protected scheduler endpoint. The in-container Node worker calls it every minute
 * with Authorization: Bearer <ROUND_SCHEDULER_SECRET>; no external cron is required.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.ROUND_SCHEDULER_SECRET;
  if (!secret || !safeSecretMatch(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const now = new Date();
  const horizon = new Date(now.getTime() + (MAX_FUTURE_ROUNDS + 1) * ROUND_INTERVAL_MS);
  let created = 0;
  let closed = 0;
  let drawn = 0;
  let prizesSettled = 0;
  let failures = 0;
  let pixChecked = 0;
  let pixConfirmed = 0;
  let pixNeedsReconciliation = 0;
  let paidPurchasesChecked = 0;
  let paidPurchasesAllocated = 0;
  let paidPurchasesWaiting = 0;
  const errorDetails: Array<{ stage: string; message: string; entityId?: string }> = [];
  const recordFailure = (stage: string, error: unknown, entityId?: string) => {
    const message = error instanceof Error ? error.message : String(error);
    errorDetails.push({ stage, message, ...(entityId ? { entityId } : {}) });
    console.error('[round-scheduler] stage failed', { stage, entityId, error: message, stack: error instanceof Error ? error.stack : undefined });
    failures += 1;
  };

  // Maintain 96 upcoming 15-minute numeric rounds, covering the next 24 hours.
  // This endpoint still runs every minute for precise opening, cutoff, draw and Pix reconciliation.
  const slots = resultSlots(now, horizon).slice(0, MAX_FUTURE_ROUNDS);
  const existingRounds = await authPrisma.round.findMany({
    where: { resultAt: { in: slots }, status: { not: "CANCELLED" } },
    select: { resultAt: true },
  });
  const existingResultTimes = new Set(existingRounds.map((round) => round.resultAt.getTime()));
  for (const resultAt of slots) {
    const code = roundCode(resultAt);
    if (existingResultTimes.has(resultAt.getTime())) continue;
    try {
      const previous = await authPrisma.round.findFirst({
        where: { resultAt: { lt: resultAt }, status: { not: "CANCELLED" } },
        orderBy: { resultAt: "desc" },
        select: { resultAt: true },
      });
      const startsAt = previous ? new Date(previous.resultAt.getTime() + MINUTE_MS) : new Date(resultAt.getTime() - ROUND_INTERVAL_MS + MINUTE_MS);
      const cutoffAt = new Date(resultAt.getTime() - MINUTE_MS);
      if (startsAt >= cutoffAt) continue;
      await authPrisma.$transaction(async (tx) => {
        const round = await tx.round.create({
          data: { code, startsAt, cutoffAt, resultAt, status: "SCHEDULED" },
          select: { id: true },
        });
        await tx.auditEvent.create({
          data: { action: "ROUND_SCHEDULED_AUTOMATICALLY", entityType: "Round", entityId: round.id,
            metadata: { code, startsAt: startsAt.toISOString(), cutoffAt: cutoffAt.toISOString(), resultAt: resultAt.toISOString(), timeZone: TIME_ZONE } },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      created += 1;
      existingResultTimes.add(resultAt.getTime());
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      recordFailure('round_creation', error, code);
    }
  }

  // Allocate CASH purchases whose funds were already accepted while the
  // scheduler had no complete sequence of future rounds available.
  try {
    const allocation = await allocatePaidPurchases(authPrisma, 50);
    paidPurchasesChecked = allocation.checked;
    paidPurchasesAllocated = allocation.allocated;
    paidPurchasesWaiting = allocation.waiting;
    failures += allocation.failures;
    errorDetails.push(...allocation.errorDetails.map((detail) => ({ stage: 'paid_purchase_allocation', message: detail.message, entityId: detail.purchaseId })));
  } catch (error) {
    recordFailure('paid_purchase_allocation_batch', error);
  }

  // Reconcile pending Pix orders independently of the browser. Closing the QR modal
  // must not disable the direct-provider fallback. updatedAt is only a throttle/claim,
  // never the game decision clock.
  const stalePendingPix = await authPrisma.payment.findMany({
    where: {
      status: "PENDING",
      updatedAt: { lt: new Date(now.getTime() - 10_000) },
      provider: "MERCADO_PAGO",
      providerPaymentId: { not: null },
    },
    select: { id: true },
    orderBy: [{ updatedAt: "asc" }, { createdAt: "asc" }],
    take: 50,
  });
  for (const payment of stalePendingPix) {
    const claimed = await authPrisma.payment.updateMany({
      where: {
        id: payment.id,
        status: "PENDING",
        updatedAt: { lt: new Date(now.getTime() - 10_000) },
      },
      data: { updatedAt: now },
    });
    if (claimed.count !== 1) continue;
    pixChecked += 1;
    try {
      const outcome = await reconcilePixPaymentFromProvider(authPrisma, payment.id);
      if (outcome === "confirmed" || outcome === "already_confirmed") pixConfirmed += 1;
      if (outcome === "late_or_unavailable") pixNeedsReconciliation += 1;
    } catch (error) {
      recordFailure('pix_reconciliation', error, payment.id);
    }
  }

  // Cashier financial close is independent from the 15-minute draw lifecycle.
  // It catches up missed 18:00 boundaries and then creates/reconciles only the
  // Super Sena remittance charges; it never gates round scheduling or draws.
  let cashierSettlementsCreated = 0;
  let cashierCommissionsCredited = 0;
  let remittanceOrdersCreated = 0;
  let remittancesChecked = 0;
  let remittancesConfirmed = 0;
  try {
    const closures = await processDueSuperSenaCashierClosures(authPrisma, now);
    cashierSettlementsCreated = closures.settlementsCreated;
    cashierCommissionsCredited = closures.commissionsCredited;
    if (closures.failures) {
      failures += closures.failures;
      errorDetails.push({ stage: "cashier_daily_settlement", message: `${closures.failures} fechamento(s) falharam` });
    }
    const remittances = await processSuperSenaRemittanceCharges(authPrisma, now);
    remittanceOrdersCreated = remittances.ordersCreated;
    remittancesChecked = remittances.checked;
    remittancesConfirmed = remittances.confirmed;
    failures += remittances.ordersFailed + remittances.reconciliationFailures;
    if (remittances.ordersFailed || remittances.reconciliationFailures) {
      errorDetails.push({
        stage: "cashier_remittance",
        message: `${remittances.ordersFailed} criação(ões) e ${remittances.reconciliationFailures} reconciliação(ões) falharam`,
      });
    }
  } catch (error) {
    recordFailure("cashier_financial_close", error);
  }

  // Process closures before draws; both operations lock the round and are safe to retry.
  const dueToClose = await authPrisma.round.findMany({
    where: { status: { in: ["SCHEDULED", "OPEN"] }, cutoffAt: { lte: now } },
    select: { id: true }, orderBy: { cutoffAt: "asc" }, take: 100,
  });
  for (const round of dueToClose) {
    try { await closeRound(authPrisma, round.id); closed += 1; } catch (error) { recordFailure('round_closure', error, round.id); }
  }

  const dueToOpen = await authPrisma.round.findMany({
    where: { status: "SCHEDULED", startsAt: { lte: now }, cutoffAt: { gt: now } },
    select: { id: true }, orderBy: { startsAt: "asc" }, take: 100,
  });
  for (const round of dueToOpen) {
    try { await openRound(authPrisma, round.id); } catch (error) { recordFailure('round_opening', error, round.id); }
  }

  const dueToDraw = await authPrisma.round.findMany({
    where: { status: "CLOSED", resultAt: { lte: now } },
    select: { id: true }, orderBy: { resultAt: "asc" }, take: 100,
  });
  for (const round of dueToDraw) {
    try { await drawRoundResults(authPrisma, round.id); drawn += 1; } catch (error) { recordFailure('round_draw', error, round.id); }
  }

  // Retry every completed round without a successful automatic settlement audit.
  // The settlement service locks the round and uses stable ledger idempotency keys.
  const dueToSettle = await authPrisma.$queryRaw<Array<{ id: string }>>`
    SELECT r."id"
    FROM "Round" r
    WHERE r."status" = 'COMPLETED'
      AND r."resultNumber" IS NOT NULL
      AND r."resultAt" <= ${now}
      AND NOT EXISTS (
        SELECT 1 FROM "AuditEvent" a
        WHERE a."entityType" = 'Round'
          AND a."entityId" = r."id"
          AND a."action" IN ('NUMERIC_ROUND_PRIZES_SETTLED', 'NUMERIC_ROUND_PRIZES_SETTLED_AUTOMATICALLY')
      )
    ORDER BY r."resultAt" ASC, r."id" ASC
    LIMIT 100
  `;
  for (const round of dueToSettle) {
    try {
      await settleNumericRoundPrizes(authPrisma, round.id);
      prizesSettled += 1;
    } catch (error) {
      recordFailure('prize_settlement', error, round.id);
    }
  }

  // Expire unclaimed physical prizes seven days after the actual result publication.
  // A request registered on or before the deadline remains eligible, even if payment is pending.
  let prizesExpired = 0;
  try {
    const expiredCandidates = await authPrisma.$queryRaw<Array<{ id: string; prizeCents: number; receiptCode: string | null }>>`
      SELECT l."id", l."prizeCents", p."receiptCode"
      FROM "NumericParticipationLine" l
      JOIN "PurchaseParticipation" pp ON pp."id" = l."participationId"
      JOIN "Round" r ON r."id" = pp."roundId"
      JOIN "Purchase" p ON p."id" = pp."purchaseId"
      LEFT JOIN "PrizePaymentRequest" req ON req."participationLineId" = l."id"
      LEFT JOIN "NumericPrizePayout" payout ON payout."participationLineId" = l."id"
      WHERE l."prizeCents" > 0
        AND l."prizeExpiredAt" IS NULL
        AND l."prizeCreditedAt" IS NULL
        AND payout."id" IS NULL
        AND pp."status" = 'CONFIRMED'
        AND p."status" = 'CONFIRMED'
        AND r."status" = 'COMPLETED'
        AND r."resultPublishedAt" IS NOT NULL
        AND r."resultPublishedAt" + INTERVAL '7 days' <= ${now}
        AND (req."id" IS NULL OR req."requestedAt" > r."resultPublishedAt" + INTERVAL '7 days')
      ORDER BY r."resultPublishedAt" ASC, l."id" ASC
      LIMIT 500
    `;
    for (const item of expiredCandidates) {
      await authPrisma.$transaction(async (tx) => {
        const changed = await tx.numericParticipationLine.updateMany({
          where: { id: item.id, prizeExpiredAt: null, prizeCreditedAt: null, prizePayout: { is: null } },
          data: { prizeExpiredAt: now },
        });
        if (changed.count !== 1) return;
        await tx.auditEvent.create({ data: {
          action: "PHYSICAL_PRIZE_EXPIRED_UNCLAIMED",
          entityType: "NumericParticipationLine",
          entityId: item.id,
          metadata: {
            receiptCode: item.receiptCode,
            prizeCents: item.prizeCents,
            expiredAt: now.toISOString(),
            rule: "7 dias corridos após a publicação efetiva do resultado",
            betAndReceiptPreserved: true,
          },
        } });
        prizesExpired += 1;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    }
  } catch (error) {
    recordFailure("prize_expiration", error);
  }


  // Pix Prêmio: expire unclaimed cash prizes seven days after the batch draw.
  // Any redemption already reserved before the deadline remains in reconciliation.
  let couponRedemptionsExpired = 0;
  try {
    const expiredCoupons = await authPrisma.$queryRaw<Array<{ id: string; storeId: string; deadline: Date }>>`
      SELECT c."id", c."storeId", c."customerRedemptionDeadline" AS "deadline"
      FROM "Coupon" c
      WHERE c."status" = 'WINNER'
        AND c."customerRedemptionDeadline" IS NOT NULL
        AND c."customerRedemptionDeadline" <= ${now}
        AND NOT EXISTS (
          SELECT 1 FROM "CouponPayout" payout WHERE payout."couponId" = c."id"
        )
      ORDER BY c."customerRedemptionDeadline" ASC, c."id" ASC
      LIMIT 500
    `;
    for (const candidate of expiredCoupons) {
      try {
        await authPrisma.$transaction(async (tx) => {
          const changed = await tx.$queryRaw<Array<{ id: string; storeId: string; deadline: Date }>>`
            UPDATE "Coupon" c
            SET "status" = 'EXPIRED'
            WHERE c."id" = ${candidate.id}
              AND c."status" = 'WINNER'
              AND c."customerRedemptionDeadline" IS NOT NULL
              AND c."customerRedemptionDeadline" <= ${now}
              AND NOT EXISTS (
                SELECT 1 FROM "CouponPayout" payout WHERE payout."couponId" = c."id"
              )
            RETURNING c."id", c."storeId", c."customerRedemptionDeadline" AS "deadline"
          `;
          const coupon = changed[0];
          if (!coupon) return;
          await tx.auditEvent.create({ data: {
            action: "COUPON_PRIZE_EXPIRED_TO_PLATFORM",
            entityType: "Coupon",
            entityId: coupon.id,
            metadata: {
              storeId: coupon.storeId,
              deadline: coupon.deadline.toISOString(),
              expiredAt: now.toISOString(),
              rule: "7 dias corridos após a publicação do resultado do grupo",
              unclaimedPrizeDestination: "APE",
            },
          } });
          couponRedemptionsExpired += 1;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        recordFailure("coupon_prize_expiration", error, candidate.id);
      }
    }
  } catch (error) {
    recordFailure("coupon_prize_expiration_scan", error);
  }

  return NextResponse.json({
    ok: failures === 0, created, closed, drawn, prizesSettled, prizesExpired, couponRedemptionsExpired, failures, timeZone: TIME_ZONE,
    pixChecked, pixConfirmed, pixNeedsReconciliation,
    cashierSettlementsCreated, cashierCommissionsCredited,
    remittanceOrdersCreated, remittancesChecked, remittancesConfirmed,
    paidPurchasesChecked, paidPurchasesAllocated, paidPurchasesWaiting, errorDetails,
  }, {
    status: failures === 0 ? 200 : 207, headers: { "Cache-Control": "no-store" },
  });
}
