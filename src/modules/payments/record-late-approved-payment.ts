import { Prisma, type PrismaClient } from "@/generated/prisma/client";

/**
 * Records provider-confirmed money when the internal purchase is no longer
 * eligible for automatic confirmation. This requires manual reconciliation;
 * it never issues a title or participation.
 */
export async function recordLateApprovedPayment(
  prisma: PrismaClient,
  input: {
    purchaseId: string;
    paymentId: string;
    providerStatus: string;
    providerStatusDetail: string | null;
  },
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Serialize duplicate provider notifications for the same purchase before
    // checking the audit trail; AuditEvent intentionally has no unique key.
    await tx.$queryRaw`SELECT p."id" FROM "Purchase" p JOIN "Payment" pay ON pay."purchaseId" = p."id" WHERE pay."id" = ${input.paymentId} AND p."id" = ${input.purchaseId} FOR UPDATE OF p, pay`;
    const prior = await tx.auditEvent.findFirst({
      where: {
        action: "PIX_PAYMENT_APPROVED_AFTER_PURCHASE_TERMINAL",
        entityType: "Purchase",
        entityId: input.purchaseId,
      },
      select: { id: true },
    });
    if (prior) return;
    await tx.auditEvent.create({
      data: {
        action: "PIX_PAYMENT_APPROVED_AFTER_PURCHASE_TERMINAL",
        entityType: "Purchase",
        entityId: input.purchaseId,
        metadata: {
          paymentId: input.paymentId,
          providerStatus: input.providerStatus,
          providerStatusDetail: input.providerStatusDetail,
          requiresManualReconciliation: true,
          note: "Provider reports an approved Pix payment, but the internal purchase is no longer pending. No title or participation was issued.",
        },
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
