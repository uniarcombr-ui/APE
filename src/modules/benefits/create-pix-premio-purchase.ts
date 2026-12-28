import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { calculateCommissionCents } from "@/domain/cashier-commission";
import { createPixOrder, getPixOrder } from "@/modules/payments/mercado-pago";
import { issueCouponForConfirmedPurchase } from "./issue-coupon";

const TICKET_PRICE_CENTS = 500;
const CASHIER_COMMISSION_BASIS_POINTS = 2_000;

export type PixPremioPaymentMethod = "PIX" | "CASH";

export async function createPixPremioPurchase(
  prisma: PrismaClient,
  input: { cashierId: string; idempotencyKey: string; paymentMethod: PixPremioPaymentMethod },
) {
  if (!input.cashierId.trim() || input.idempotencyKey.length < 16 || input.idempotencyKey.length > 200) {
    throw new Error("PIX_PREMIO_PURCHASE_INPUT_INVALID");
  }

  let purchase = await prisma.purchase.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: { payment: true, coupon: true },
  });
  let replayed = Boolean(purchase);

  if (purchase) {
    if (purchase.productCode !== "PIX_PREMIO" || purchase.cashierId !== input.cashierId
      || purchase.totalCents !== TICKET_PRICE_CENTS || purchase.paymentMethod !== input.paymentMethod) {
      throw new Error("PIX_PREMIO_IDEMPOTENCY_CONFLICT");
    }
    if (purchase.status === "CONFIRMED" && purchase.coupon) {
      const batch = await prisma.couponBatch.findUnique({ where: { id: purchase.coupon.batchId } });
      return { purchase, coupon: purchase.coupon, batch, payment: null, replayed: true };
    }
    if (purchase.status !== "PENDING_PAYMENT" || input.paymentMethod !== "PIX" || !purchase.payment) {
      throw new Error("PIX_PREMIO_SALE_TERMINAL");
    }
  } else if (input.paymentMethod === "CASH") {
    const created = await prisma.$transaction(async (tx) => {
      const cashier = await tx.user.findUnique({
        where: { id: input.cashierId },
        select: { id: true, role: true, status: true, storeId: true, store: { select: { status: true } } },
      });
      if (!cashier || cashier.role !== "CASHIER" || cashier.status !== "ACTIVE" || !cashier.storeId) {
        throw new Error("COUPON_ISSUER_FORBIDDEN");
      }
      if (cashier.store?.status !== "ACTIVE") throw new Error("COUPON_STORE_INACTIVE");

      const now = new Date();
      const receiptCode = "PP-" + randomBytes(8).toString("hex").toUpperCase();
      const newPurchase = await tx.purchase.create({
        data: {
          productCode: "PIX_PREMIO",
          cashierId: cashier.id,
          status: "CONFIRMED",
          paymentMethod: "CASH",
          totalCents: TICKET_PRICE_CENTS,
          receiptCode,
          idempotencyKey: input.idempotencyKey,
          confirmedAt: now,
        },
      });
      await tx.cashierCommission.create({
        data: {
          purchaseId: newPurchase.id,
          cashierId: cashier.id,
          rateBasisPoints: CASHIER_COMMISSION_BASIS_POINTS,
          amountCents: calculateCommissionCents(TICKET_PRICE_CENTS, CASHIER_COMMISSION_BASIS_POINTS),
        },
      });
      const issued = await issueCouponForConfirmedPurchase(tx, newPurchase.id);
      await tx.auditEvent.create({
        data: {
          actorId: cashier.id,
          action: "PIX_PREMIO_CASH_PURCHASE_CONFIRMED",
          entityType: "Purchase",
          entityId: newPurchase.id,
          metadata: {
            receiptCode,
            couponCode: issued.coupon.publicCode,
            amountCents: TICKET_PRICE_CENTS,
            cashierCommissionCents: calculateCommissionCents(TICKET_PRICE_CENTS, CASHIER_COMMISSION_BASIS_POINTS),
            confirmedAt: now.toISOString(),
          },
        },
      });
      return { purchase: newPurchase, coupon: issued.coupon, batch: issued.batch };
    }, { isolationLevel: "Serializable" });
    return { ...created, payment: null, replayed: false };
  } else {
    const created = await prisma.$transaction(async (tx) => {
      const cashier = await tx.user.findUnique({
        where: { id: input.cashierId },
        select: { id: true, role: true, status: true, storeId: true, store: { select: { status: true } } },
      });
      if (!cashier || cashier.role !== "CASHIER" || cashier.status !== "ACTIVE" || !cashier.storeId) {
        throw new Error("COUPON_ISSUER_FORBIDDEN");
      }
      if (cashier.store?.status !== "ACTIVE") throw new Error("COUPON_STORE_INACTIVE");
      return tx.purchase.create({
        data: {
          productCode: "PIX_PREMIO",
          cashierId: cashier.id,
          status: "PENDING_PAYMENT",
          paymentMethod: "PIX",
          totalCents: TICKET_PRICE_CENTS,
          idempotencyKey: input.idempotencyKey,
          payment: {
            create: {
              provider: "MERCADO_PAGO",
              status: "PENDING",
              amountCents: TICKET_PRICE_CENTS,
              idempotencyKey: "pix-payment:" + input.idempotencyKey,
            },
          },
        },
        include: { payment: true, coupon: true },
      });
    }, { isolationLevel: "Serializable" });
    purchase = created;
    replayed = false;
  }

  const payment = purchase.payment;
  if (!payment || payment.provider !== "MERCADO_PAGO" || purchase.paymentMethod !== "PIX") {
    throw new Error("PIX_PREMIO_PAYMENT_NOT_FOUND");
  }

  const checkout = payment.providerPaymentId
    ? await getPixOrder(payment.providerPaymentId)
    : await createPixOrder({
        purchaseId: purchase.id,
        paymentIdempotencyKey: payment.idempotencyKey,
        playerId: input.cashierId,
        amountCents: TICKET_PRICE_CENTS,
        productCode: "PIX_PREMIO",
      });
  if (!checkout) throw new Error("MERCADO_PAGO_NOT_CONFIGURED");

  const updatedPayment = await prisma.payment.update({
    where: { id: payment.id },
    data: {
      providerPaymentId: checkout.orderId,
      pixCopyPaste: checkout.qrCode,
      pixQrCodeBase64: checkout.qrCodeBase64,
      pixTicketUrl: checkout.ticketUrl,
      providerStatus: checkout.status,
      providerStatusDetail: checkout.statusDetail,
    },
  });

  return { purchase, coupon: null, batch: null, payment: updatedPayment, replayed };
}
