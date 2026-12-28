import type { PrismaClient } from "@/generated/prisma/client";
import { classifyPixOrderStatus, getVerifiedPixOrder } from "@/modules/payments/mercado-pago";

type RemittanceConfirmation =
  | { source: "MERCADO_PAGO"; providerStatus: string }
  | { source: "MANUAL"; adminId: string; receivedAmountCents: number; reference?: string | null };

/**
 * The one settlement path used by provider confirmation and in-person receipt.
 * It releases the commission already credited at the daily close; it never
 * creates a second commission credit.
 */
export async function settleCashierRemittance(
  prisma: PrismaClient,
  chargeId: string,
  confirmation: RemittanceConfirmation,
) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "CashierRemittanceCharge" WHERE "id" = ${chargeId} FOR UPDATE
    `;
    if (rows.length !== 1) throw new Error("CASHIER_REMITTANCE_NOT_FOUND");

    const charge = await tx.cashierRemittanceCharge.findUnique({
      where: { id: chargeId },
      include: { settlement: { select: { id: true, cashierId: true } } },
    });
    if (!charge) throw new Error("CASHIER_REMITTANCE_NOT_FOUND");
    if (charge.status === "PAID") return { outcome: "already_paid" as const, chargeId };
    if (charge.status !== "PENDING") throw new Error("CASHIER_REMITTANCE_NOT_PENDING");

    if (confirmation.source === "MANUAL") {
      if (!confirmation.adminId.trim() || confirmation.receivedAmountCents !== charge.amountCents) {
        throw new Error("CASHIER_REMITTANCE_AMOUNT_MISMATCH");
      }
    }

    const now = new Date();
    const changed = await tx.cashierRemittanceCharge.updateMany({
      where: { id: charge.id, status: "PENDING", amountCents: charge.amountCents },
      data: {
        status: "PAID",
        confirmedAt: now,
        ...(confirmation.source === "MERCADO_PAGO"
          ? { providerStatus: confirmation.providerStatus }
          : {
              manuallyConfirmedAt: now,
              confirmedById: confirmation.adminId,
              confirmationReference: confirmation.reference?.trim() || null,
            }),
      },
    });
    if (changed.count !== 1) throw new Error("CASHIER_REMITTANCE_CONCURRENT_UPDATE");

    const released = await tx.ledgerEntry.updateMany({
      where: {
        settlementId: charge.settlementId,
        productCode: charge.productCode,
        type: "CASHIER_COMMISSION_CREDIT",
        availableAt: { not: null },
      },
      data: { availableAt: now },
    });

    await tx.auditEvent.create({
      data: {
        actorId: confirmation.source === "MANUAL" ? confirmation.adminId : null,
        action: `${charge.productCode === "PIX_PREMIO" ? "PIX_PREMIO" : "SUPER_SENA"}_CASHIER_REMITTANCE_CONFIRMED_${confirmation.source === "MANUAL" ? "MANUALLY" : "BY_PROVIDER"}`,
        entityType: "CashierRemittanceCharge",
        entityId: charge.id,
        metadata: {
          settlementId: charge.settlementId,
          cashierId: charge.cashierId,
          productCode: charge.productCode,
          amountCents: charge.amountCents,
          provider: charge.provider,
          source: confirmation.source,
          releasedCommissionEntries: released.count,
          confirmedAt: now.toISOString(),
        },
      },
    });

    return { outcome: "paid" as const, chargeId: charge.id, releasedCommissionEntries: released.count };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** Reconciles a pending remittance only against Mercado Pago's canonical order. */
export async function reconcileCashierRemittanceFromProvider(
  prisma: PrismaClient,
  chargeId: string,
) {
  const charge = await prisma.cashierRemittanceCharge.findUnique({
    where: { id: chargeId },
    select: {
      id: true, provider: true, providerOrderId: true, amountCents: true,
      status: true, settlementId: true, productCode: true,
    },
  });
  if (!charge || charge.provider !== "MERCADO_PAGO" || !charge.providerOrderId) return "not_pending" as const;
  if (charge.status === "PAID") return "already_paid" as const;
  if (charge.status !== "PENDING") return "not_pending" as const;

  const canonical = await getVerifiedPixOrder(charge.providerOrderId);
  const status = classifyPixOrderStatus(canonical);
  if (
    canonical.orderId !== charge.providerOrderId ||
    canonical.externalReference !== `${charge.productCode === "PIX_PREMIO" ? "pix_premio" : "super_sena"}_cashier_remittance_${charge.settlementId}` ||
    canonical.currency !== "BRL" ||
    canonical.amountCents !== charge.amountCents ||
    canonical.paymentMethodId?.toLowerCase() !== "pix" ||
    canonical.paymentMethodType?.toLowerCase() !== "bank_transfer"
  ) {
    throw new Error("MERCADO_PAGO_REMITTANCE_ORDER_MISMATCH");
  }

  await prisma.cashierRemittanceCharge.updateMany({
    where: { id: charge.id, status: "PENDING" },
    data: { providerStatus: status.providerStatus },
  });

  if (!status.approved) return "still_pending" as const;
  if (canonical.paymentAmountCents !== charge.amountCents) {
    throw new Error("MERCADO_PAGO_REMITTANCE_AMOUNT_MISMATCH");
  }

  const result = await settleCashierRemittance(prisma, charge.id, {
    source: "MERCADO_PAGO",
    providerStatus: status.providerStatus,
  });
  return result.outcome === "paid" ? "confirmed" as const : "already_paid" as const;
}
