import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { calculateCashierSettlement } from "@/modules/cashier-settlement";
import { createCashierRemittancePixOrder } from "@/modules/payments/mercado-pago";
import { reconcileCashierRemittanceFromProvider } from "@/modules/cashier-remittance";

const BUSINESS_TIME_ZONE = "America/Sao_Paulo";
const LOCKED_UNTIL_SETTLED = new Date("9999-12-31T23:59:59.999Z");
const MAX_CATCH_UP_PER_CASHIER = 30;

function businessParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function cutoffForBusinessDate(year: number, month: number, day: number) {
  // Sao Paulo is UTC-03:00 for the documented operating schedule.
  return new Date(Date.UTC(year, month - 1, day, 21, 0, 0, 0));
}

function nextDailyCutoff(after: Date, now: Date): Date | null {
  const p = businessParts(after);
  let candidate = cutoffForBusinessDate(Number(p.year), Number(p.month), Number(p.day));
  if (candidate.getTime() <= after.getTime()) {
    candidate = new Date(candidate.getTime() + 24 * 60 * 60 * 1000);
  }
  return candidate.getTime() <= now.getTime() ? candidate : null;
}

function businessDate(cutoff: Date) {
  const p = businessParts(cutoff);
  return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)));
}

/**
 * Executes missed 18:00 closings per cashier login. Each boundary has a stable
 * idempotency key, and a cashier row lock serializes it against sales allocation.
 */
export async function processDueCashierClosures(
  prisma: PrismaClient,
  now = new Date(),
  cashierIds?: readonly string[],
) {
  const cashiers = await prisma.user.findMany({
    where: { role: "CASHIER", status: "ACTIVE", ...(cashierIds ? { id: { in: [...cashierIds] } } : {}) },
    select: { id: true, createdAt: true },
    orderBy: { id: "asc" },
  });
  const result = { cashiersChecked: cashiers.length, settlementsCreated: 0, commissionsCredited: 0, failures: 0 };
  for (const cashier of cashiers) {
    for (let attempt = 0; attempt < MAX_CATCH_UP_PER_CASHIER; attempt += 1) {
      try {
        const outcome = await prisma.$transaction(async (tx) => {
          // READ COMMITTED is intentional: after waiting for this lock, subsequent\n          // statements must see a sale confirmation that held the same cashier lock.\n          // SERIALIZABLE would retain a snapshot established before the lock wait.\n          await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${cashier.id} AND "role" = 'CASHIER' FOR UPDATE`;
          const last = await tx.cashierSettlement.findFirst({
            where: { cashierId: cashier.id },
            orderBy: [{ settledAt: "desc" }, { id: "desc" }],
            select: { settledAt: true },
          });
          const previous = last?.settledAt ?? cashier.createdAt;
          const cutoff = nextDailyCutoff(previous, now);
          if (!cutoff) return null;
          const key = `ape:cashier-close:${cashier.id}:${cutoff.toISOString()}`;
          const already = await tx.cashierSettlement.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
          if (already) return null;

          const calculation = await calculateCashierSettlement(tx, cashier.id, previous, cutoff);
          const saved = await tx.cashierSettlement.create({
            data: {
              cashierId: cashier.id,
              productCode: "APE",
              periodStartAt: previous,
              businessDate: businessDate(cutoff),
              idempotencyKey: key,
              settledAt: cutoff,
              cashSalesCents: calculation.cashSalesCents,
              pixSalesCents: calculation.pixSalesCents,
              totalSalesCents: calculation.totalSalesCents,
              salesCount: calculation.salesCount,
              gamesCount: calculation.gamesCount,
              commissionCents: calculation.commissionCents,
              cashPrizePayoutCount: calculation.cashPrizePayoutCount,
              cashPrizePayoutCents: calculation.cashPrizePayoutCents,
              pendingCashSalesCount: calculation.pendingCashSalesCount,
              pendingCashSalesCents: calculation.pendingCashSalesCents,
            },
          });

          if (calculation.commissionCents > 0) {
            await tx.ledgerEntry.create({
              data: {
                userId: cashier.id,
                settlementId: saved.id,
                productCode: "APE",
                availableAt: calculation.cashSalesCents > 0 ? LOCKED_UNTIL_SETTLED : null,
                type: "CASHIER_COMMISSION_CREDIT",
                amountCents: calculation.commissionCents,
                idempotencyKey: `ape:commission-credit:${saved.id}`,
                description: "Comissão APE — fechamento diário",
              },
            });
          }

          if (calculation.cashSalesCents > 0) {
            await tx.cashierRemittanceCharge.create({
              data: {
                settlementId: saved.id,
                cashierId: cashier.id,
                productCode: "APE",
                provider: "MERCADO_PAGO",
                idempotencyKey: `ape:remittance:${saved.id}`,
                amountCents: calculation.cashSalesCents,
                status: "PENDING",
              },
            });
          }

          await tx.auditEvent.create({
            data: {
              action: "APE_CASHIER_DAILY_SETTLEMENT_CREATED",
              entityType: "CashierSettlement",
              entityId: saved.id,
              metadata: {
                cashierId: cashier.id,
                productCode: "APE",
                periodStartAt: previous.toISOString(),
                cutoffAt: cutoff.toISOString(),
                cashSalesCents: calculation.cashSalesCents,
                pixSalesCents: calculation.pixSalesCents,
                commissionCents: calculation.commissionCents,
                remittanceAmountCents: calculation.cashSalesCents,
                pendingCashSalesCount: calculation.pendingCashSalesCount,
              },
            },
          });
          return { settlementId: saved.id, commissionCents: calculation.commissionCents, cutoff };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

        if (!outcome) break;
        result.settlementsCreated += 1;
        if (outcome.commissionCents > 0) result.commissionsCredited += 1;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
        result.failures += 1;
        console.error("[ape-cashier-settlement] closing failed", {
          cashierId: cashier.id,
          error: error instanceof Error ? error.message : String(error),
        });
        break;
      }
    }
  }
  return result;
}


/** Creates/reuses each pending Mercado Pago order and reconciles its canonical status. */
export async function processCashierRemittanceCharges(prisma: PrismaClient, now = new Date()) {
  const pendingOrders = await prisma.cashierRemittanceCharge.findMany({
    where: { status: "PENDING", provider: "MERCADO_PAGO", providerOrderId: null },
    select: {
      id: true, settlementId: true, cashierId: true, idempotencyKey: true, amountCents: true,
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
  let ordersCreated = 0;
  let ordersFailed = 0;
  for (const charge of pendingOrders) {
    try {
      const checkout = await createCashierRemittancePixOrder({
        settlementId: charge.settlementId,
        cashierId: charge.cashierId,
        idempotencyKey: charge.idempotencyKey,
        amountCents: charge.amountCents,
      });
      if (!checkout) continue;
      await prisma.cashierRemittanceCharge.updateMany({
        where: { id: charge.id, status: "PENDING", providerOrderId: null },
        data: {
          providerOrderId: checkout.orderId,
          pixCopyPaste: checkout.qrCode,
          pixQrCodeBase64: checkout.qrCodeBase64,
          pixTicketUrl: checkout.ticketUrl,
          providerStatus: checkout.status,
        },
      });
      ordersCreated += 1;
    } catch (error) {
      ordersFailed += 1;
      console.error("[cashier-remittance] Pix order creation failed", {
        chargeId: charge.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const due = await prisma.cashierRemittanceCharge.findMany({
    where: {
      status: "PENDING", provider: "MERCADO_PAGO", providerOrderId: { not: null },
      updatedAt: { lt: new Date(now.getTime() - 10_000) },
    },
    select: { id: true },
    orderBy: [{ updatedAt: "asc" }, { createdAt: "asc" }],
    take: 50,
  });
  let checked = 0;
  let confirmed = 0;
  let reconciliationFailures = 0;
  for (const charge of due) {
    const claimed = await prisma.cashierRemittanceCharge.updateMany({
      where: { id: charge.id, status: "PENDING", updatedAt: { lt: new Date(now.getTime() - 10_000) } },
      data: { updatedAt: now },
    });
    if (claimed.count !== 1) continue;
    checked += 1;
    try {
      const outcome = await reconcileCashierRemittanceFromProvider(prisma, charge.id);
      if (outcome === "confirmed" || outcome === "already_paid") confirmed += 1;
    } catch (error) {
      reconciliationFailures += 1;
      console.error("[cashier-remittance] reconciliation failed", {
        chargeId: charge.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { ordersCreated, ordersFailed, checked, confirmed, reconciliationFailures };
}
