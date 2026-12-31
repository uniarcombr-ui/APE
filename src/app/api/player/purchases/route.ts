import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  const purchases = await authPrisma.purchase.findMany({
    where: { playerId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true, status: true, productCode: true, paymentMethod: true,
      totalCents: true, currency: true, receiptCode: true, createdAt: true, confirmedAt: true,
      payment: { select: { status: true, provider: true, confirmedAt: true } },
      participations: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true, status: true, totalCents: true,
          round: { select: { code: true, status: true, resultNumber: true, resultPublishedAt: true } },
          numericLines: {
            select: {
              numberValue: true, tensCents: true, hundredsCents: true, milharCents: true,
              quinaCents: true, senaCents: true, prizeCents: true, prizeCreditedAt: true,
              prizeExpiredAt: true,
              prizePayout: { select: { channel: true, amountCents: true, reference: true, paidAt: true } },
              prizePaymentRequest: {
                select: {
                  grossCents: true, administrativeFeeCents: true, transactionFeeCents: true,
                  netCents: true, status: true, requestedAt: true, providerTransferReceiptUrl: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    purchases: purchases.map((purchase) => ({
      ...purchase,
      createdAt: purchase.createdAt.toISOString(),
      confirmedAt: purchase.confirmedAt?.toISOString() ?? null,
      payment: purchase.payment ? {
        status: purchase.payment.status,
        provider: purchase.payment.provider,
        confirmedAt: purchase.payment.confirmedAt?.toISOString() ?? null,
      } : null,
      participations: purchase.participations.map((participation) => ({
        ...participation,
        round: {
          ...participation.round,
          resultPublishedAt: participation.round.resultPublishedAt?.toISOString() ?? null,
        },
        numericLines: participation.numericLines.map((line) => ({
          ...line,
          prizeCreditedAt: line.prizeCreditedAt?.toISOString() ?? null,
          prizeExpiredAt: line.prizeExpiredAt?.toISOString() ?? null,
          prizePayout: line.prizePayout ? { ...line.prizePayout, paidAt: line.prizePayout.paidAt.toISOString() } : null,
          prizePaymentRequest: line.prizePaymentRequest ? {
            ...line.prizePaymentRequest,
            requestedAt: line.prizePaymentRequest.requestedAt.toISOString(),
          } : null,
        })),
      })),
    })),
  }, { headers });
}
