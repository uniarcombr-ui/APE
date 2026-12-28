import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { createPixPremioPurchase } from "@/modules/benefits/create-pix-premio-purchase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

const schema = z.object({
  idempotencyKey: z.string().trim().min(16).max(200),
  paymentMethod: z.enum(["PIX", "CASH"]),
}).strict();

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol)
      && parsed.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }

  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Selecione Pix ou dinheiro e envie uma chave de operação válida." }, { status: 400, headers });
  }

  try {
    const result = await createPixPremioPurchase({
      } as never, {
      cashierId: user.id,
      idempotencyKey: parsed.data.idempotencyKey,
      paymentMethod: parsed.data.paymentMethod,
    });
    if (result.coupon) {
      const store = await result.coupon.storeId
        ? (await import("@/lib/auth/session")).authPrisma.store.findUnique({
            where: { id: result.coupon.storeId }, select: { name: true },
          })
        : null;
      return NextResponse.json({
        purchaseId: result.purchase.id,
        purchaseStatus: result.purchase.status,
        paymentStatus: "CONFIRMED",
        coupon: {
          code: result.coupon.publicCode,
          storeName: store?.name ?? "Loja participante",
          purchaseAmountCents: result.coupon.purchaseAmountCents,
          prizeAmountCents: result.batch?.prizePerWinnerCents ?? null,
          status: result.coupon.status,
          issuedAt: result.coupon.issuedAt.toISOString(),
          redemptionDeadline: result.coupon.customerRedemptionDeadline?.toISOString() ?? null,
        },
        batch: result.batch ? {
          sequenceNumber: result.batch.sequenceNumber,
          status: result.batch.status,
          completedAt: result.batch.completedAt?.toISOString() ?? null,
        } : null,
        replayed: result.replayed,
      }, { status: result.replayed ? 200 : 201, headers });
    }

    const payment = result.payment;
    if (!payment?.pixCopyPaste) {
      return NextResponse.json({
        error: "A venda está registrada, mas o QR Code Pix ainda não está disponível. Tente novamente com a mesma operação.",
        code: "PIX_QR_NOT_READY",
        purchaseId: result.purchase.id,
      }, { status: 502, headers });
    }
    return NextResponse.json({
      purchaseId: result.purchase.id,
      purchaseStatus: result.purchase.status,
      paymentStatus: payment.status,
      payment: {
        copyPaste: payment.pixCopyPaste,
        qrCodeBase64: payment.pixQrCodeBase64,
        ticketUrl: payment.pixTicketUrl,
        providerStatus: payment.providerStatus,
      },
      replayed: result.replayed,
      message: "Aguardando confirmação do Mercado Pago. O título só será emitido após a confirmação do pagamento.",
    }, { status: result.replayed ? 200 : 201, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "PIX_PREMIO_PURCHASE_INPUT_INVALID") return NextResponse.json({ error: "Dados da compra inválidos." }, { status: 400, headers });
    if (code === "PIX_PREMIO_IDEMPOTENCY_CONFLICT") return NextResponse.json({ error: "Esta chave de operação já foi usada em outra compra." }, { status: 409, headers });
    if (code === "PIX_PREMIO_SALE_TERMINAL") return NextResponse.json({ error: "Esta operação já foi encerrada. Inicie uma nova compra." }, { status: 409, headers });
    if (code === "COUPON_ISSUER_FORBIDDEN") return NextResponse.json({ error: "O cambista precisa estar vinculado a uma loja ativa para operar o Pix Prêmio." }, { status: 403, headers });
    if (code === "COUPON_STORE_INACTIVE") return NextResponse.json({ error: "A loja vinculada ao cambista está inativa." }, { status: 403, headers });
    if (code === "COUPON_SHARED_DRAW_CONFIG_UNAVAILABLE" || code === "COUPON_SHARED_DRAW_CONFIG_INVALID") {
      return NextResponse.json({ error: "A fila global do Pix Prêmio ainda não está configurada corretamente." }, { status: 503, headers });
    }
    if (code.startsWith("COUPON_BATCH_") || code.startsWith("COUPON_QUEUE_")) {
      return NextResponse.json({ error: "A fila global precisa de reconciliação administrativa antes de receber novas vendas." }, { status: 409, headers });
    }
    if (code === "MERCADO_PAGO_NOT_CONFIGURED" || code === "MERCADOPAGO_PAYER_EMAIL_DOMAIN_MISSING") {
      return NextResponse.json({ error: "O recebimento via Mercado Pago ainda não está configurado." }, { status: 503, headers });
    }
    return NextResponse.json({
      error: "Não foi possível registrar a compra. Se houve tentativa de Pix, repita usando a mesma chave de operação.",
    }, { status: 502, headers });
  }
}
