import "server-only";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { calculateCommissionCents } from "@/domain/cashier-commission";
import { issueCouponInTransaction } from "@/modules/benefits/issue-coupon";

export async function createCashPixPremioPurchase(
  prisma: PrismaClient,
  input: { cashierId: string; idempotencyKey: string; purchaseAmountCents: number },
) {
  if (!input.cashierId.trim() || input.idempotencyKey.length < 16 || input.idempotencyKey.length > 200
    || !Number.isSafeInteger(input.purchaseAmountCents) || input.purchaseAmountCents < 100
    || input.purchaseAmountCents > 2_147_483_647) {
    throw new Error("PIX_PREMIO_CASH_PURCHASE_INPUT_INVALID");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${input.cashierId} AND "role" = 'CASHIER' FOR UPDATE`;
    const cashier = await tx.user.findUnique({
      where: { id: input.cashierId },
      select: { id: true, role: true, status: true, storeId: true },
    });
    if (!cashier || cashier.role !== "CASHIER" || cashier.status !== "ACTIVE" || !cashier.storeId) {
      throw new Error("PIX_PREMIO_CASHIER_NOT_ELIGIBLE");
    }

    const existing = await tx.purchase.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) {
      if (existing.productCode !== "PIX_PREMIO" || existing.paymentMethod !== "CASH"
        || existing.cashierId !== cashier.id
        || existing.status !== "CONFIRMED" || !existing.receiptCode) {
        throw new Error("PIX_PREMIO_CASH_PURCHASE_IDEMPOTENCY_CONFLICT");
      }
      const coupon = await tx.coupon.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (!coupon || coupon.issuedById !== cashier.id || coupon.purchaseAmountCents !== existing.totalCents) throw new Error("PIX_PREMIO_CASH_PURCHASE_INVARIANT");
      const batch = await tx.couponBatch.findUnique({ where: { id: coupon.batchId } });
      return { purchase: existing, coupon, batch, replayed: true };
    }

    const pendingRemittance = await tx.cashierRemittanceCharge.findFirst({
      where: { cashierId: cashier.id, status: "PENDING" },
      select: { id: true },
    });
    if (pendingRemittance) throw new Error("CASHIER_FINANCIAL_BLOCKED");

    const now = new Date();
    const purchase = await tx.purchase.create({
      data: {
        cashierId: cashier.id,
        status: "CONFIRMED",
        productCode: "PIX_PREMIO",
        paymentMethod: "CASH",
        totalCents: input.purchaseAmountCents,
        currency: "BRL",
        confirmedAt: now,
        idempotencyKey: input.idempotencyKey,
      },
    });
    const issued = await issueCouponInTransaction(tx, {
      issuedById: cashier.id,
      idempotencyKey: input.idempotencyKey,
      purchaseAmountCents: input.purchaseAmountCents,
      purchaseId: purchase.id,
    });
    if (issued.coupon.issuedById !== cashier.id || issued.coupon.purchaseAmountCents !== input.purchaseAmountCents) {
      throw new Error("PIX_PREMIO_CASH_PURCHASE_IDEMPOTENCY_CONFLICT");
    }
    const updatedPurchase = await tx.purchase.update({
      where: { id: purchase.id },
      data: { receiptCode: issued.coupon.publicCode },
    });
    await tx.cashierCommission.create({
      data: {
        purchaseId: purchase.id,
        cashierId: cashier.id,
        rateBasisPoints: 2000,
        amountCents: calculateCommissionCents(input.purchaseAmountCents, 2000),
      },
    });
    await tx.auditEvent.create({
      data: {
        actorId: cashier.id,
        action: "PIX_PREMIO_CASH_PURCHASE_CONFIRMED",
        entityType: "Purchase",
        entityId: purchase.id,
        metadata: {
          couponId: issued.coupon.id,
          publicCode: issued.coupon.publicCode,
          batchId: issued.batch?.id ?? null,
          batchSequence: issued.batch?.sequenceNumber ?? null,
          purchaseAmountCents: input.purchaseAmountCents,
        },
      },
    });
    return { purchase: updatedPurchase, coupon: issued.coupon, batch: issued.batch, replayed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 15_000, timeout: 30_000 });
}
