import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { createPixOrder, getPixOrder } from "@/modules/payments/mercado-pago";
import { DEFAULT_PRODUCT_PRICING, parseProductPricing } from "@/domain/product-pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const schema = z.object({ idempotencyKey: z.string().trim().min(16).max(200) }).strict();

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

async function getTitlePrice() {
  const setting = await authPrisma.setting.findUnique({ where: { key: "product_pricing" } });
  if (!setting) return DEFAULT_PRODUCT_PRICING.pixPremioTitleCents;
  let raw: unknown;
  try { raw = JSON.parse(setting.value); } catch { throw new Error("PIX_PREMIO_PRICING_INVALID"); }
  const pricing = parseProductPricing(raw);
  if (!pricing) throw new Error("PIX_PREMIO_PRICING_INVALID");
  return pricing.pixPremioTitleCents;
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  try {
    return NextResponse.json({ priceCents: await getTitlePrice(), currency: "BRL" }, { headers });
  } catch {
    return NextResponse.json({ error: "O preço do título não está disponível." }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe uma chave de idempotência válida." }, { status: 400, headers });

  try {
    const purchase = await authPrisma.$transaction(async (tx) => {
      const existing = await tx.purchase.findUnique({
        where: { idempotencyKey: parsed.data.idempotencyKey },
        include: { payment: true },
      });
      if (existing) {
        if (existing.productCode !== "PIX_PREMIO" || existing.playerId !== user.id ||
            existing.cashierId !== null || existing.paymentMethod !== "PIX" || !existing.payment ||
            existing.payment.provider !== "MERCADO_PAGO" || existing.payment.amountCents !== existing.totalCents) {
          throw new Error("PIX_PREMIO_PLAYER_IDEMPOTENCY_CONFLICT");
        }
        return existing;
      }
      const priceCents = await getTitlePrice();
      const paymentKey = "pix-premio-player-payment-" + createHash("sha256").update(parsed.data.idempotencyKey).digest("hex");
      return tx.purchase.create({
        data: {
          playerId: user.id,
          status: "PENDING_PAYMENT",
          productCode: "PIX_PREMIO",
          paymentMethod: "PIX",
          totalCents: priceCents,
          currency: "BRL",
          idempotencyKey: parsed.data.idempotencyKey,
          payment: { create: {
            provider: "MERCADO_PAGO",
            idempotencyKey: paymentKey,
            status: "PENDING",
            amountCents: priceCents,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000),
          } },
        },
        include: { payment: true },
      });
    }, { isolationLevel: "Serializable", maxWait: 15_000, timeout: 30_000 });

    if (purchase.status === "CONFIRMED" && purchase.payment?.status === "CONFIRMED") {
      return NextResponse.json({ purchase: { id: purchase.id, status: purchase.status, totalCents: purchase.totalCents }, paymentActionRequired: false }, { status: 200, headers });
    }
    const payment = purchase.payment;
    if (!payment || payment.provider !== "MERCADO_PAGO" || payment.amountCents !== purchase.totalCents) {
      return NextResponse.json({ error: "A cobrança desta compra não está disponível.", code: "PAYMENT_INVARIANT" }, { status: 409, headers });
    }
    const checkout = payment.providerPaymentId
      ? await getPixOrder(payment.providerPaymentId)
      : await createPixOrder({
          purchaseId: purchase.id,
          paymentIdempotencyKey: payment.idempotencyKey,
          payerId: user.id,
          amountCents: purchase.totalCents,
          productCode: "PIX_PREMIO",
        });
    if (!checkout) return NextResponse.json({ error: "O Mercado Pago não está configurado para gerar a cobrança Pix.", code: "PIX_CHECKOUT_UNAVAILABLE", purchaseId: purchase.id }, { status: 503, headers });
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
    if (!saved.pixCopyPaste) return NextResponse.json({
      error: "O QR Code Pix ainda está sendo preparado. Tente novamente com a mesma chave de idempotência.",
      code: "PIX_QR_NOT_READY", purchaseId: purchase.id,
    }, { status: 502, headers });
    return NextResponse.json({
      purchase: { id: purchase.id, status: purchase.status, totalCents: purchase.totalCents, currency: "BRL" },
      pixCheckout: { copyPaste: saved.pixCopyPaste, qrCodeBase64: saved.pixQrCodeBase64, ticketUrl: saved.pixTicketUrl },
      paymentActionRequired: true,
      message: "O título será emitido e inserido no grupo global após a confirmação efetiva do Mercado Pago.",
    }, { status: 201, headers });
  } catch (error) {
    if (error instanceof Error && error.message === "PIX_PREMIO_PLAYER_IDEMPOTENCY_CONFLICT") {
      return NextResponse.json({ error: "A chave de idempotência já foi usada em outra operação.", code: error.message }, { status: 409, headers });
    }
    return NextResponse.json({ error: "Não foi possível preparar a compra agora. Repita com a mesma chave de idempotência." }, { status: 502, headers });
  }
}
