import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma } from "@/lib/auth/session";
import { maskPixKey, parsePixKeyInput } from "@/lib/wallet/pix-key";
import { getNumericPrizeReview } from "@/domain/numeric-prize-review";
import { isNumericPrizeClaimWindowOpen } from "@/domain/numeric-prize-claim-window";
import { calculatePrizeFeeBatch } from "@/domain/prize-fees";
import { encryptPixKey } from "@/lib/wallet/pix-key-encryption";
import { createAsaasPixTransfer } from "@/modules/payments/asaas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

function parsePayload(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (typeof body.participationLineId !== "string" || !body.participationLineId) return null;
  const pix = parsePixKeyInput(body);
  return pix ? { participationLineId: body.participationLineId, ...pix } : null;
}
function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try { const parsed = new URL(origin); return ["https:", "http:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host; }
  catch { return false; }
}

export async function POST(request: NextRequest, context: { params: Promise<{ receiptCode: string }> }) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const { receiptCode: raw } = await context.params;
  const receiptCode = raw.replace(/\s/g, "").toUpperCase();
  if (!/^SQ-[A-Z0-9]{8,32}$/.test(receiptCode)) return NextResponse.json({ error: "Código de recibo inválido." }, { status: 400, headers });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const input = parsePayload(body);
  if (!input) return NextResponse.json({ error: "Informe o tipo e uma chave Pix válida." }, { status: 400, headers });

  try {
    const batch = await authPrisma.$transaction(async tx => {
      const purchase = await tx.purchase.findUnique({ where: { receiptCode }, select: {
        id: true, status: true, paymentMethod: true, confirmedAt: true, cashierId: true, playerId: true,
        payment: { select: { status: true, confirmedAt: true } },
      } });
      if (!purchase) throw new Error("RECEIPT_NOT_FOUND");
      // Only cashier-issued bearer titles may request a public Asaas payout.
      // Digital Player prizes are credited automatically to the Player wallet.
      if (!purchase.cashierId || purchase.playerId) throw new Error("PHYSICAL_RECEIPT_ONLY");
      const confirmed = purchase.status === "CONFIRMED" && !!purchase.confirmedAt &&
        (purchase.paymentMethod === "CASH" || purchase.paymentMethod === "WALLET" ||
          (purchase.payment?.status === "CONFIRMED" && !!purchase.payment.confirmedAt));
      if (!confirmed) throw new Error("PAYMENT_NOT_CONFIRMED");

      const selected = await tx.numericParticipationLine.findFirst({ where: {
        id: input.participationLineId,
        participation: { purchaseId: purchase.id, status: "CONFIRMED", round: { status: "COMPLETED", resultNumber: { not: null } } },
      }, select: { id: true, prizeCents: true, prizeCreditedAt: true, prizeExpiredAt: true, prizePaymentRequest: { select: { requestedAt: true } }, participation: { select: { round: { select: { resultPublishedAt: true } } } } } });
      if (!selected) throw new Error("PRIZE_NOT_FOUND");
      const selectedDeadline = selected.participation.round.resultPublishedAt
        ? selected.participation.round.resultPublishedAt.getTime() + 7 * 24 * 60 * 60 * 1000 : null;
      const alreadyRequestedInTime = Boolean(selected.prizePaymentRequest?.requestedAt && selectedDeadline && selected.prizePaymentRequest.requestedAt.getTime() <= selectedDeadline);
      if (selected.prizeExpiredAt || (selectedDeadline !== null && Date.now() >= selectedDeadline && !alreadyRequestedInTime && !selected.prizeCreditedAt)) throw new Error("PRIZE_EXPIRED");

      const openBatch = await tx.prizePaymentBatch.findFirst({ where: {
        purchaseId: purchase.id, status: { in: ["PENDING", "PROCESSING"] },
      }, select: { id: true } });
      if (openBatch) throw new Error("BATCH_ALREADY_EXISTS");

      const candidateRows = await tx.numericParticipationLine.findMany({ where: {
        participation: { purchaseId: purchase.id, status: "CONFIRMED", round: { status: "COMPLETED", resultNumber: { not: null }, resultPublishedAt: { not: null } } },
        prizeCents: { gt: 0 }, prizeExpiredAt: null, prizeCreditedAt: null, prizePayout: null,
      }, select: {
        id: true, numberValue: true, prizeCents: true, prizeCreditedAt: true,
        tensCents: true, hundredsCents: true, milharCents: true, quinaCents: true, senaCents: true,
        ruleVersion: true, ruleSnapshot: true,
        participation: { select: { round: { select: { resultNumber: true, resultPublishedAt: true } } } },
        prizePaymentRequest: { select: { id: true, requestedAt: true, status: true, providerTransferStatus: true, batchId: true, grossCents: true, administrativeFeeCents: true, transactionFeeCents: true, netCents: true, feeRuleVersion: true, batch: { select: { status: true, providerTransferStatus: true } } } },
      }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
      // A timely request remains eligible for recovery after the public
      // seven-day window, but only the terminal-provider checks below can
      // unlock a retry. Unrequested expired prizes are excluded.
      const candidateNow = new Date();
      const candidates = candidateRows.filter(line =>
        isNumericPrizeClaimWindowOpen(
          line.participation.round.resultPublishedAt,
          line.prizePaymentRequest?.requestedAt ?? null,
          candidateNow,
        ),
      );
      if (!candidates.length || !candidates.some(line => line.id === selected.id)) throw new Error("PRIZE_NOT_AVAILABLE");
      if (candidates.some(line => {
        const previous = line.prizePaymentRequest;
        if (!previous) return false;
        // Retry only after the provider's canonical state is terminal and
        // both the request and its original batch agree on FAILED/CANCELLED.
        // Timeouts, missing IDs and ambiguous reconciliation remain locked.
        const requestFailed = previous.status === "FAILED"
          && (previous.providerTransferStatus === "FAILED" || previous.providerTransferStatus === "CANCELLED");
        const batchFailed = previous.batch?.status === "FAILED"
          && previous.batch.providerTransferStatus === previous.providerTransferStatus;
        return !(previous.batchId && requestFailed && batchFailed);
      })) throw new Error("REQUEST_ALREADY_EXISTS");

      const feeLines = candidates.map(line => {
        const grossCents = line.prizeCents ?? 0;
        const review = getNumericPrizeReview({
          numberValue: line.numberValue, tensCents: line.tensCents,
          hundredsCents: line.hundredsCents, milharCents: line.milharCents,
          quinaCents: line.quinaCents, senaCents: line.senaCents,
          ruleVersion: line.ruleVersion, ruleSnapshot: line.ruleSnapshot,
        }, line.participation.round.resultNumber);
        if (grossCents <= 0 || line.prizeCreditedAt || !isNumericPrizeClaimWindowOpen(line.participation.round.resultPublishedAt, line.prizePaymentRequest?.requestedAt ?? null, candidateNow) || !review?.calculationConsistent ||
            review.calculatedPrizeCents !== grossCents) throw new Error("PRIZE_CALCULATION_MISMATCH");
        return { id: line.id, grossCents, oldRequestId: line.prizePaymentRequest?.id ?? null };
      });
      const calculatedFees = calculatePrizeFeeBatch(feeLines);
      // A retry must reuse each line's original immutable fee snapshot. Only
      // first-time requests calculate a new snapshot under the current rule.
      const allocationsList = calculatedFees.allocations.map(item => {
        const previous = candidates.find(line => line.id === item.id)?.prizePaymentRequest;
        if (!previous) return item;
        if (previous.feeRuleVersion !== "physical-prize-fees-v2"
          || previous.grossCents !== item.grossCents
          || ![previous.administrativeFeeCents, previous.transactionFeeCents, previous.netCents].every(Number.isSafeInteger)
          || previous.administrativeFeeCents < 0 || previous.transactionFeeCents < 0
          || previous.netCents !== previous.grossCents - previous.administrativeFeeCents - previous.transactionFeeCents) {
          throw new Error("PRIZE_FEE_SNAPSHOT_MISMATCH");
        }
        return {
          id: item.id, grossCents: previous.grossCents,
          administrativeFeeCents: previous.administrativeFeeCents,
          transactionFeeCents: previous.transactionFeeCents, netCents: previous.netCents,
        };
      });
      const fees = allocationsList.reduce((sum, item) => ({
        grossCents: sum.grossCents + item.grossCents,
        administrativeFeeCents: sum.administrativeFeeCents + item.administrativeFeeCents,
        transactionFeeCents: sum.transactionFeeCents + item.transactionFeeCents,
        netCents: sum.netCents + item.netCents,
      }), { grossCents: 0, administrativeFeeCents: 0, transactionFeeCents: 0, netCents: 0 });
      if (!Object.values(fees).every(Number.isSafeInteger)) throw new Error("PRIZE_FEE_SNAPSHOT_MISMATCH");
      // Persist the complete fee allocation before requesting the provider transfer.

      const batchId = "ppb_" + randomUUID().replace(/-/g, "");
      const now = new Date();
      const encryptedPixKey = encryptPixKey(input.pixKey);
      const paymentReference = "ape-numeric-prize-batch-" + batchId;
      const allocations = new Map(allocationsList.map(item => [item.id, item]));
      await tx.prizePaymentBatch.create({ data: {
        id: batchId, purchaseId: purchase.id,
        pixKey: null, pixKeyEncrypted: encryptedPixKey, pixKeyMasked: maskPixKey(input.pixKey), pixKeyType: input.pixKeyType,
        holderName: null,
        holderCpfMasked: "Não informado",
        grossCents: fees.grossCents, administrativeFeeCents: fees.administrativeFeeCents,
        transactionFeeCents: fees.transactionFeeCents, netCents: fees.netCents,
        feeRuleVersion: "physical-prize-fees-v2", status: "PROCESSING",
        requestedAt: now, reviewedAt: null, reviewerId: null,
        paymentReference, transferRequestedAt: now,
        items: { create: feeLines.map(line => ({ participationLineId: line.id, amountCents: line.grossCents })) },
      } });
      for (const line of feeLines) {
        const allocation = allocations.get(line.id)!;
        const requestData = {
          purchaseId: purchase.id, batchId,
          pixKey: null, pixKeyEncrypted: encryptedPixKey, pixKeyMasked: maskPixKey(input.pixKey), pixKeyType: input.pixKeyType,
          holderName: null, holderNameEncrypted: null, holderCpfEncrypted: null,
          holderCpfMasked: "Não informado",
          grossCents: allocation.grossCents, administrativeFeeCents: allocation.administrativeFeeCents,
          transactionFeeCents: allocation.transactionFeeCents, netCents: allocation.netCents,
          feeRuleVersion: "physical-prize-fees-v2", status: "PROCESSING" as const,
          requestedAt: now, reviewedAt: null, reviewerId: null,
          paymentReference,
          providerTransferId: null, providerTransferStatus: "RESERVED",
          providerTransferReceiptUrl: null, providerTransferFailureReason: null,
          transferRequestedAt: now,
        };
        if (line.oldRequestId) {
          await tx.prizePaymentRequest.update({ where: { id: line.oldRequestId }, data: requestData });
        } else {
          await tx.prizePaymentRequest.create({ data: {
            ...requestData, id: "ppr_" + randomUUID().replace(/-/g, ""),
            participationLineId: line.id,
          } });
        }
      }
      await tx.auditEvent.create({ data: {
        action: "PRIZE_PIX_BATCH_REQUESTED", entityType: "PrizePaymentBatch", entityId: batchId,
        metadata: { receiptCode, lineCount: feeLines.length, grossCents: fees.grossCents,
          administrativeFeeCents: fees.administrativeFeeCents, transactionFeeCents: fees.transactionFeeCents,
          netCents: fees.netCents, pixKeyMasked: maskPixKey(input.pixKey), pixKeyType: input.pixKeyType,
        },
      } });
      return { id: batchId, paymentReference, pixKey: input.pixKey, pixKeyType: input.pixKeyType, grossCents: fees.grossCents,
        administrativeFeeCents: fees.administrativeFeeCents, transactionFeeCents: fees.transactionFeeCents,
        netCents: fees.netCents, lineCount: feeLines.length, requestedAt: now };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    let transferId: string | null = null;
    let transferStatus = "PROCESSING";
    try {
      const transfer = await createAsaasPixTransfer({
        amountCents: batch.netCents,
        pixKey: batch.pixKey,
        pixKeyType: batch.pixKeyType,
        externalReference: batch.paymentReference,
        description: "APE - prêmio Super Sena",
      });
      if (!transfer.id) throw new Error("ASAAS_TRANSFER_ID_MISSING");
      transferId = transfer.id;
      transferStatus = transfer.status ?? "PENDING";
      await authPrisma.$transaction(async tx => {
        await tx.prizePaymentBatch.updateMany({
          where: { id: batch.id, status: "PROCESSING", providerTransferId: null },
          data: { providerTransferId: transfer.id, providerTransferStatus: transferStatus },
        });
        await tx.prizePaymentRequest.updateMany({
          where: { batchId: batch.id, status: "PROCESSING" },
          data: { providerTransferStatus: transferStatus },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const status = error && typeof error === "object" && "status" in error
        ? Number((error as { status?: unknown }).status) : 0;
      const providerCode = error && typeof error === "object" && "providerCode" in error
        ? String((error as { providerCode?: unknown }).providerCode ?? "") : "";
      const definitiveRejection = providerCode === "invalid_action"
        || (status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status));
      if (definitiveRejection) {
        const reason = error instanceof Error ? error.message.slice(0, 500) : "Asaas recusou a transferência.";
        await authPrisma.$transaction(async tx => {
          await tx.prizePaymentBatch.updateMany({
            where: { id: batch.id, status: "PROCESSING", providerTransferId: null },
            data: { status: "FAILED", providerTransferStatus: "REJECTED", providerTransferFailureReason: reason },
          });
          await tx.prizePaymentRequest.updateMany({
            where: { batchId: batch.id, status: "PROCESSING" },
            data: { status: "FAILED", providerTransferStatus: "REJECTED", providerTransferFailureReason: reason },
          });
          await tx.auditEvent.create({ data: {
            action: "NUMERIC_PRIZE_BATCH_PROVIDER_REJECTED",
            entityType: "PrizePaymentBatch", entityId: batch.id,
            metadata: { provider: "ASAAS", httpStatus: status, providerCode: providerCode || null, reason },
          } });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        transferStatus = "REJECTED";
      }
      // Timeouts, throttling, conflicts and 5xx responses are ambiguous. Keep
      // the reservation locked and let reconciliation query the exact reference.
    }
    return NextResponse.json({ success: true, batch: {
      id: batch.id, grossCents: batch.grossCents, administrativeFeeCents: batch.administrativeFeeCents,
      transactionFeeCents: batch.transactionFeeCents, netCents: batch.netCents, lineCount: batch.lineCount,
      transferId, transferStatus,
    }, status: transferStatus === "REJECTED" ? "FAILED" : "PROCESSING", message: transferStatus === "REJECTED" ? "O Asaas recusou a transferência. O prêmio permanece registrado para nova tentativa após conferência." : "Solicitação recebida. A transferência Pix foi iniciada e só será considerada paga após confirmação do Asaas." }, { status: 202, headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
      return NextResponse.json({ error: "Este recibo foi atualizado simultaneamente ou já possui uma solicitação. Atualize o recibo e tente novamente." }, { status: 409, headers });
    }
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, [string, number]> = {
      RECEIPT_NOT_FOUND: ["Recibo não encontrado.", 404],
      PHYSICAL_RECEIPT_ONLY: ["Prêmios de participação digital são creditados automaticamente na carteira do Jogador e não podem ser solicitados por esta página.", 409],
      PAYMENT_NOT_CONFIRMED: ["O pagamento deste recibo ainda não está confirmado.", 409],
      PRIZE_NOT_FOUND: ["O prêmio informado não pertence a este recibo.", 404],
      PRIZE_NOT_AVAILABLE: ["Não há prêmios elegíveis para pagamento neste recibo.", 409],
      PRIZE_EXPIRED: ["Prazo encerrado: o prêmio não foi solicitado nos 7 dias corridos após a divulgação do resultado e está expirado.", 409],
      PRIZE_CALCULATION_MISMATCH: ["Um dos valores premiados diverge do recálculo oficial. O lote inteiro foi bloqueado para conferência.", 409],
      PRIZE_FEE_SNAPSHOT_MISMATCH: ["O histórico de taxas de uma tentativa anterior está inconsistente. O lote foi bloqueado para conferência.", 409],
      REQUEST_ALREADY_EXISTS: ["Este recibo já possui uma solicitação em análise ou pagamento registrado.", 409],
      BATCH_ALREADY_EXISTS: ["Este recibo já possui uma solicitação em análise ou pagamento registrado. Consulte o andamento no próprio recibo.", 409],
    };
    const mapped = messages[code];
    return NextResponse.json({ error: mapped?.[0] ?? "Não foi possível enviar a solicitação Pix." }, { status: mapped?.[1] ?? 500, headers });
  }
}
