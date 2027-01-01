import { NextRequest, NextResponse } from "next/server";
import { authPrisma } from "@/lib/auth/session";
import { calculateNumberPrizeCents } from "@/modules/numbers/calculate-number-prize";
import { calculatePrizeFees } from "@/domain/prize-fees";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
type RouteContext = { params: Promise<{ receiptCode: string }> };
export async function GET(_request: NextRequest, context: RouteContext) {
  const { receiptCode: rawCode } = await context.params;
  const receiptCode = rawCode.replace(/\s/g, "").toUpperCase();
  if (!/^SQ-[A-Z0-9]{8,32}$/.test(receiptCode)) return NextResponse.json({ valid: false, message: "Código de recibo inválido." }, { status: 400, headers });
  try {
    const purchase = await authPrisma.purchase.findUnique({
      where: { receiptCode },
      select: {
        receiptCode: true, status: true, paymentMethod: true, totalCents: true, currency: true, confirmedAt: true, cashierId: true, playerId: true,
        payment: { select: { status: true, confirmedAt: true } },
        participations: {
          where: { status: "CONFIRMED" }, orderBy: { round: { resultAt: "asc" } },
          select: {
            round: { select: { code: true, status: true, resultNumber: true, startsAt: true, resultAt: true, resultPublishedAt: true } },
            numericLines: {
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: { id: true, numberValue: true, tensCents: true, hundredsCents: true, milharCents: true, quinaCents: true, senaCents: true, ruleVersion: true, ruleSnapshot: true, prizeCents: true, prizeAdministrativeFeeCents: true, prizeTransactionFeeCents: true, prizeNetCents: true, prizeFeeRuleVersion: true, prizeCreditedAt: true, prizeExpiredAt: true, prizePayout: { select: { channel: true, paidAt: true } }, prizePaymentRequest: { select: { status: true, providerTransferStatus: true, grossCents: true, administrativeFeeCents: true, transactionFeeCents: true, netCents: true, pixKeyMasked: true, requestedAt: true, batch: { select: { id: true, status: true, providerTransferStatus: true, grossCents: true, administrativeFeeCents: true, transactionFeeCents: true, netCents: true } } } } },
            },
          },
        },
      },
    });
    if (!purchase) return NextResponse.json({ valid: false, message: "Este código não corresponde a um recibo registrado na Super Sena." }, { status: 404, headers });
    const paymentConfirmed = purchase.paymentMethod === "CASH" || purchase.paymentMethod === "WALLET"
      ? purchase.status === "CONFIRMED" && purchase.confirmedAt !== null
      : purchase.status === "CONFIRMED" && purchase.payment?.status === "CONFIRMED" && purchase.payment.confirmedAt !== null;
    if (!paymentConfirmed) return NextResponse.json({
      valid: false, receiptCode: purchase.receiptCode,
      message: "O registro existe, mas o pagamento não está confirmado. Não aceite este documento como recibo pago.",
    }, { headers });
    const rounds = purchase.participations.map((participation) => {
      const round = participation.round;
      const completed = round.status === "COMPLETED" && Boolean(round.resultNumber);
      const now = Date.now();
      const status = round.status === "CANCELLED" ? "RODADA_CANCELADA" : completed ? "RESULTADO_PUBLICADO"
        : now < round.resultAt.getTime() ? "SORTEIO_AGUARDANDO" : "AGUARDANDO_RESULTADO_OFICIAL";
      const numbers = participation.numericLines.map((line) => {
        let calculated: number | null = null;
        if (completed && round.resultNumber) {
          try {
            calculated = calculateNumberPrizeCents({
              numberValue: line.numberValue, tensCents: line.tensCents,
              hundredsCents: line.hundredsCents, milharCents: line.milharCents, senaCents: line.senaCents,
              quinaCents: line.quinaCents, ruleVersion: line.ruleVersion, ruleSnapshot: line.ruleSnapshot,
            }, round.resultNumber);
          } catch { /* Never guess if saved rules are inconsistent. */ }
        }
        const prize = line.prizeCents ?? calculated;
        const prizeExpiresAt = round.resultPublishedAt ? new Date(round.resultPublishedAt.getTime() + 7 * 24 * 60 * 60 * 1000) : null;
        const requestedWithinDeadline = Boolean(line.prizePaymentRequest?.requestedAt && prizeExpiresAt && line.prizePaymentRequest.requestedAt.getTime() <= prizeExpiresAt.getTime());
        const prizeExpired = Boolean(completed && prize !== null && prize > 0 && !line.prizeCreditedAt && !line.prizePayout && (line.prizeExpiredAt || (prizeExpiresAt && now >= prizeExpiresAt.getTime() && !requestedWithinDeadline)));
        const persistedRequest = line.prizePaymentRequest;
        const feePreview = prize !== null && prize > 0
          ? persistedRequest
            ? {
                grossCents: persistedRequest.grossCents,
                administrativeFeeCents: persistedRequest.administrativeFeeCents,
                transactionFeeCents: persistedRequest.transactionFeeCents,
                totalFeeCents: persistedRequest.administrativeFeeCents + persistedRequest.transactionFeeCents,
                netCents: persistedRequest.netCents,
              }
            : line.prizeCreditedAt && line.prizeFeeRuleVersion === "LEGACY_NO_FEE_V1"
              ? { grossCents: prize, administrativeFeeCents: 0, transactionFeeCents: 0, totalFeeCents: 0, netCents: prize }
              : line.prizeFeeRuleVersion && line.prizeFeeRuleVersion !== "LEGACY_NO_FEE_V1"
                ? {
                    grossCents: prize,
                    administrativeFeeCents: line.prizeAdministrativeFeeCents,
                    transactionFeeCents: line.prizeTransactionFeeCents,
                    totalFeeCents: line.prizeAdministrativeFeeCents + line.prizeTransactionFeeCents,
                    netCents: line.prizeNetCents,
                  }
                : (() => {
                    const fees = calculatePrizeFees(prize);
                    return {
                      grossCents: fees.grossCents,
                      administrativeFeeCents: fees.administrativeFeeCents,
                      transactionFeeCents: fees.transactionFeeCents,
                      totalFeeCents: fees.totalFeeCents,
                      netCents: fees.netCents,
                    };
                  })()
          : null;
        return { participationLineId: line.id, numberValue: line.numberValue,
          resultStatus: prizeExpired ? "EXPIRADO" : !completed ? "AGUARDANDO" : prize !== null ? prize > 0 ? "PREMIADA" : "NAO_PREMIADA" : "AGUARDANDO_APURACAO",
          prizeCents: completed && prize !== null && prize > 0 ? prize : null, prizeFeePreview: completed ? feePreview : null, prizeExpired, prizeExpiresAt: prizeExpiresAt?.toISOString() ?? null,
          prizePaid: Boolean(line.prizeCreditedAt || line.prizePayout), payoutChannel: line.prizePayout?.channel ?? null, paidAt: line.prizePayout?.paidAt.toISOString() ?? line.prizeCreditedAt?.toISOString() ?? null, paymentRequest: line.prizePaymentRequest ? { status: line.prizePaymentRequest.status, providerTransferStatus: line.prizePaymentRequest.providerTransferStatus, grossCents: line.prizePaymentRequest.grossCents, administrativeFeeCents: line.prizePaymentRequest.administrativeFeeCents, transactionFeeCents: line.prizePaymentRequest.transactionFeeCents, netCents: line.prizePaymentRequest.netCents, pixKeyMasked: line.prizePaymentRequest.pixKeyMasked, batch: line.prizePaymentRequest.batch ? { id: line.prizePaymentRequest.batch.id, status: line.prizePaymentRequest.batch.status, providerTransferStatus: line.prizePaymentRequest.batch.providerTransferStatus, grossCents: line.prizePaymentRequest.batch.grossCents, administrativeFeeCents: line.prizePaymentRequest.batch.administrativeFeeCents, transactionFeeCents: line.prizePaymentRequest.batch.transactionFeeCents, netCents: line.prizePaymentRequest.batch.netCents } : null } : null };
      });
      return { roundCode: round.code, status, startsAt: round.startsAt.toISOString(), resultAt: round.resultAt.toISOString(),
        resultNumber: completed ? round.resultNumber : null, numbers };
    });
    return NextResponse.json({ valid: true, receiptCode: purchase.receiptCode, status: "CONFIRMED",
      paymentMethod: purchase.paymentMethod, totalCents: purchase.totalCents, currency: purchase.currency,
      physicalReceiptEligible: Boolean(purchase.cashierId && !purchase.playerId), playerPrizeAutoCredit: Boolean(purchase.playerId),
      confirmedAt: purchase.confirmedAt?.toISOString() ?? null,
      rounds,
      message: "Recibo registrado e pagamento confirmado no sistema oficial." }, { headers });
  } catch {
    return NextResponse.json({ valid: false, message: "Não foi possível verificar agora. Tente novamente." }, { status: 500, headers });
  }
}
