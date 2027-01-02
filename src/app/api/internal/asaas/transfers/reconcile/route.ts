import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authPrisma } from "@/lib/auth/session";
import { findAsaasTransfersByExternalReference } from "@/modules/payments/asaas";
import { POST as processTransferWebhook } from "@/app/api/payments/asaas/transfers/webhook/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const expected = process.env.ASAAS_RECONCILIATION_TOKEN?.trim();
  const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || expected.length < 32 || !received) return false;
  const a = Buffer.from(received), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reconciles each stored provider attempt independently; this endpoint never creates transfers. */
export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const token = process.env.ASAAS_PIX_EXIT_WEBHOOK_TOKEN?.trim();
  if (!token || token.length < 32) return NextResponse.json({ error: "Webhook Asaas não configurado." }, { status: 503 });

  const attempts = await authPrisma.couponPayoutTransferAttempt.findMany({
    where: { status: { in: ["PROCESSING", "UNKNOWN"] } },
    include: {
      payout: { select: { id: true, status: true, providerTransferId: true, transferAttempts: { select: { providerTransferId: true } } } },
    },
    // Rotate through the queue: attempts never reconciled (NULL) come first,
    // then the least recently checked. requestedAt breaks ties deterministically.
    orderBy: [
      { lastReconciledAt: { sort: "asc", nulls: "first" } },
      { requestedAt: "asc" },
    ],
    take: 100,
  });

  let checked = 0, recovered = 0, confirmed = 0, ambiguous = 0, errors = 0;
  for (const attempt of attempts) {
    checked++;
    try {
      // Advance the attempt before provider I/O so timeouts and errors cannot
      // pin the oldest rows at the front of every subsequent 100-item scan.
      const touched = await authPrisma.couponPayoutTransferAttempt.updateMany({
        // Compare-and-set the cursor read by this worker. If another scheduler
        // already claimed the same row, its timestamp no longer matches and
        // this worker must not query Asaas or invoke the webhook.
        where: {
          id: attempt.id,
          status: { in: ["PROCESSING", "UNKNOWN"] },
          lastReconciledAt: attempt.lastReconciledAt,
        },
        data: { lastReconciledAt: new Date() },
      });
      if (touched.count !== 1) continue;
      let transferId = attempt.providerTransferId;
      if (!transferId) {
        if (!attempt.requestedAt) { errors++; continue; }
        const allMatches = await findAsaasTransfersByExternalReference({
          externalReference: attempt.externalReference,
          requestedAt: attempt.requestedAt,
        });
        // The same business reference is intentionally reused across retries.
        // Exclude transfers already linked to another recorded attempt before
        // deciding whether one unlinked candidate belongs to this attempt.
        const knownTransferIds = new Set(attempt.payout.transferAttempts
          .filter((row) => row.providerTransferId && row.providerTransferId !== attempt.providerTransferId)
          .map((row) => row.providerTransferId as string));
        const matches = allMatches.filter((row) => row.id && !knownTransferIds.has(row.id));
        if (matches.length > 1) {
          ambiguous++;
          await authPrisma.couponPayoutTransferAttempt.updateMany({
            where: { id: attempt.id, providerTransferId: null },
            data: { status: "UNKNOWN", providerStatus: "AMBIGUOUS_PROVIDER_MATCH", lastReconciledAt: new Date() },
          });
          await authPrisma.auditEvent.create({
            data: {
              action: "COUPON_PAYOUT_PROVIDER_MATCH_AMBIGUOUS",
              entityType: "CouponPayoutTransferAttempt", entityId: attempt.id,
              metadata: { payoutId: attempt.payoutId, attemptNumber: attempt.attemptNumber, matchCount: matches.length, provider: "ASAAS" },
            },
          });
          continue;
        }
        transferId = matches[0]?.id ?? null;
        if (!transferId) continue;
        const attached = await authPrisma.$transaction(async (tx) => {
          const latest = await tx.couponPayoutTransferAttempt.findFirst({
            where: { payoutId: attempt.payoutId },
            orderBy: { attemptNumber: "desc" },
            select: { id: true },
          });
          const result = await tx.couponPayoutTransferAttempt.updateMany({
            where: { id: attempt.id, providerTransferId: null, status: { in: ["PROCESSING", "UNKNOWN"] } },
            data: { providerTransferId: transferId, provider: "ASAAS", status: "PROCESSING", lastReconciledAt: new Date() },
          });
          if (result.count === 1 && latest?.id === attempt.id) {
            await tx.couponPayout.updateMany({
              where: { id: attempt.payoutId, status: { in: ["PROCESSING", "UNKNOWN"] } },
              data: { providerTransferId: transferId, provider: "ASAAS", status: "PROCESSING" },
            });
          }
          return result.count;
        });
        if (attached !== 1) continue;
        recovered++;
      }

      const webhook = new NextRequest("https://internal.invalid/api/payments/asaas/transfers/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "asaas-access-token": token },
        body: JSON.stringify({
          id: "platform_poll_" + randomUUID(),
          event: "TRANSFER_PENDING",
          transfer: { id: transferId, externalReference: attempt.externalReference },
        }),
      });
      const response = await processTransferWebhook(webhook);
      const body = await response.json().catch(() => ({})) as { outcome?: string };
      if (!response.ok) { errors++; continue; }
      if (body.outcome === "PAID") confirmed++;
    } catch {
      errors++;
    }
  }

  const numericBatches = await authPrisma.prizePaymentBatch.findMany({
    where: { status: "PROCESSING" },
    select: { id: true, paymentReference: true, providerTransferId: true, requestedAt: true, netCents: true, lastReconciledAt: true },
    orderBy: [
      { lastReconciledAt: { sort: "asc", nulls: "first" } },
      { requestedAt: "asc" },
      { id: "asc" },
    ],
    take: 100,
  });
  for (const batch of numericBatches) {
    checked++;
    try {
      const claimed = await authPrisma.prizePaymentBatch.updateMany({
        where: { id: batch.id, status: "PROCESSING", lastReconciledAt: batch.lastReconciledAt },
        data: { lastReconciledAt: new Date() },
      });
      if (claimed.count !== 1) continue;
      let transferId = batch.providerTransferId;
      if (!transferId) {
        if (!batch.paymentReference) { errors++; continue; }
        const matches = await findAsaasTransfersByExternalReference({
          externalReference: batch.paymentReference,
          requestedAt: batch.requestedAt,
        });
        if (matches.length > 1) {
          ambiguous++;
          await authPrisma.auditEvent.create({ data: {
            action: "NUMERIC_PRIZE_BATCH_PROVIDER_MATCH_AMBIGUOUS",
            entityType: "PrizePaymentBatch", entityId: batch.id,
            metadata: { matchCount: matches.length, provider: "ASAAS" },
          } });
          continue;
        }
        transferId = matches[0]?.id ?? null;
        if (!transferId) continue;
        const attached = await authPrisma.$transaction(async tx => {
          const updated = await tx.prizePaymentBatch.updateMany({
            where: { id: batch.id, providerTransferId: null, status: "PROCESSING" },
            data: { providerTransferId: transferId, providerTransferStatus: matches[0]?.status ?? "PENDING" },
          });
          if (updated.count === 1) {
            await tx.prizePaymentRequest.updateMany({
              where: { batchId: batch.id, status: "PROCESSING" },
              data: { providerTransferStatus: matches[0]?.status ?? "PENDING" },
            });
          }
          return updated.count;
        }, { isolationLevel: "Serializable" });
        if (attached !== 1) continue;
        recovered++;
      }
      const webhook = new NextRequest("https://internal.invalid/api/payments/asaas/transfers/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "asaas-access-token": token },
        body: JSON.stringify({
          id: "platform_poll_numeric_" + randomUUID(),
          event: "TRANSFER_PENDING",
          transfer: { id: transferId, externalReference: batch.paymentReference },
        }),
      });
      const response = await processTransferWebhook(webhook);
      const body = await response.json().catch(() => ({})) as { outcome?: string };
      if (!response.ok) { errors++; continue; }
      if (body.outcome === "PAID") confirmed++;
    } catch {
      errors++;
    }
  }

  const withdrawals = await authPrisma.withdrawal.findMany({
    where: { status: "PROCESSING", paymentReference: { not: null } },
    select: { id: true, paymentReference: true, providerTransferId: true, transferRequestedAt: true, lastReconciledAt: true },
    orderBy: [
      { lastReconciledAt: { sort: "asc", nulls: "first" } },
      { transferRequestedAt: "asc" },
      { id: "asc" },
    ],
    take: 100,
  });
  for (const withdrawal of withdrawals) {
    checked++;
    try {
      const claimed = await authPrisma.withdrawal.updateMany({
        where: { id: withdrawal.id, status: "PROCESSING", lastReconciledAt: withdrawal.lastReconciledAt },
        data: { lastReconciledAt: new Date() },
      });
      if (claimed.count !== 1) continue;
      let transferId = withdrawal.providerTransferId;
      if (!transferId) {
        if (!withdrawal.paymentReference || !withdrawal.transferRequestedAt) { errors++; continue; }
        const matches = await findAsaasTransfersByExternalReference({
          externalReference: withdrawal.paymentReference,
          requestedAt: withdrawal.transferRequestedAt,
        });
        if (matches.length > 1) {
          ambiguous++;
          await authPrisma.auditEvent.create({ data: {
            action: "WALLET_WITHDRAWAL_PROVIDER_MATCH_AMBIGUOUS",
            entityType: "Withdrawal", entityId: withdrawal.id,
            metadata: { matchCount: matches.length, provider: "ASAAS" },
          } });
          continue;
        }
        transferId = matches[0]?.id ?? null;
        if (!transferId) continue;
        const attached = await authPrisma.withdrawal.updateMany({
          where: { id: withdrawal.id, providerTransferId: null, status: "PROCESSING" },
          data: { providerTransferId: transferId, providerTransferStatus: matches[0]?.status ?? "PENDING", providerRef: transferId },
        });
        if (attached.count !== 1) continue;
        recovered++;
      }
      const webhook = new NextRequest("https://internal.invalid/api/payments/asaas/transfers/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "asaas-access-token": token },
        body: JSON.stringify({
          id: "platform_poll_withdrawal_" + randomUUID(),
          event: "TRANSFER_PENDING",
          transfer: { id: transferId, externalReference: withdrawal.paymentReference },
        }),
      });
      const response = await processTransferWebhook(webhook);
      const body = await response.json().catch(() => ({})) as { outcome?: string };
      if (!response.ok) { errors++; continue; }
      if (body.outcome === "PAID") confirmed++;
    } catch {
      errors++;
    }
  }

  return NextResponse.json({ success: errors === 0 && ambiguous === 0, checked, recovered, confirmed, ambiguous, errors }, {
    headers: { "Cache-Control": "no-store" },
  });
}
