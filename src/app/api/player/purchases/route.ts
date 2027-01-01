import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createNumericPurchase } from "@/modules/purchases/create-numeric-purchase";
import { PurchaseServiceError } from "@/modules/purchases/purchase-service-error";
import { createPixOrder, getPixOrder } from "@/modules/payments/mercado-pago";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };


const purchaseSchema = z.object({ idempotencyKey: z.string().trim().min(16).max(200) }).strict();

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["https:", "http:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = purchaseSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Informe uma chave de idempotência válida." }, { status: 400, headers });

  try {
    const purchase = await createNumericPurchase(authPrisma, {
      idempotencyKey: parsed.data.idempotencyKey,
      playerId: user.id,
      paymentMethod: "PIX",
      paymentProvider: "MERCADO_PAGO",
    });
    if (purchase.status === "CONFIRMED" && purchase.payment?.status === "CONFIRMED") {
      return NextResponse.json({ purchaseId: purchase.id, status: purchase.status, paymentActionRequired: false }, { status: 200, headers });
    }
    const payment = purchase.payment;
    if (!payment || payment.provider !== "MERCADO_PAGO") {
      return NextResponse.json({ error: "A cobrança desta compra não está disponível.", code: "PAYMENT_INVARIANT" }, { status: 409, headers });
    }
    const checkout = payment.providerPaymentId
      ? await getPixOrder(payment.providerPaymentId)
      : await createPixOrder({
          purchaseId: purchase.id,
          paymentIdempotencyKey: payment.idempotencyKey,
          payerId: user.id,
          amountCents: purchase.totalCents,
        });
    if (!checkout) return NextResponse.json({ error: "O Mercado Pago não está configurado para gerar a cobrança Pix.", code: "PIX_CHECKOUT_UNAVAILABLE" }, { status: 503, headers });
    const saved = await authPrisma.payment.update({
      where: { id: payment.id },
      data: {
        providerPaymentId: checkout.orderId,
        pixCopyPaste: checkout.qrCode,
        pixQrCodeBase64: checkout.qrCodeBase64,
        pixTicketUrl: checkout.ticketUrl,
        providerStatus: checkout.status,
        providerStatusDetail: checkout.statusDetail,
      },
      select: { pixCopyPaste: true, pixQrCodeBase64: true, pixTicketUrl: true },
    });
    if (!saved.pixCopyPaste) return NextResponse.json({ error: "O QR Code Pix ainda está sendo preparado. Tente novamente com a mesma chave de idempotência.", code: "PIX_QR_NOT_READY", purchaseId: purchase.id }, { status: 502, headers });
    return NextResponse.json({
      purchaseId: purchase.id,
      status: purchase.status,
      totalCents: purchase.totalCents,
      pixCheckout: { copyPaste: saved.pixCopyPaste, qrCodeBase64: saved.pixQrCodeBase64, ticketUrl: saved.pixTicketUrl },
      paymentActionRequired: true,
    }, { status: 201, headers });
  } catch (error) {
    if (error instanceof PurchaseServiceError) {
      const status = error.code === "INVALID_ACTOR" ? 403
        : error.code === "IDEMPOTENCY_CONFLICT" || error.code === "ROUND_UNAVAILABLE" ? 409 : 400;
      return NextResponse.json({ error: error.message, code: error.code }, { status, headers });
    }
    return NextResponse.json({ error: "Não foi possível preparar a compra agora. Repita com a mesma chave de idempotência." }, { status: 502, headers });
  }
}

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
      coupon: { select: {
        status: true, numberInBatch: true, prizeAmountCents: true, customerRedemptionDeadline: true,
        batch: { select: { sequenceNumber: true, status: true, batchSize: true, winnersPerBatch: true } },
      } },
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
      coupon: purchase.coupon ? {
        ...purchase.coupon,
        customerRedemptionDeadline: purchase.coupon.customerRedemptionDeadline?.toISOString() ?? null,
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
