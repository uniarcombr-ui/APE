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
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.status !== "ACTIVE" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }
  const setting = await authPrisma.setting.findUnique({ where: { key: "product_pricing" } });
  let priceCents = DEFAULT_PRODUCT_PRICING.pixPremioTitleCents;
  if (setting) {
    let raw: unknown;
    try { raw = JSON.parse(setting.value); }
    catch { return NextResponse.json({ error: "A configuração do preço do título está inválida." }, { status: 503, headers }); }
    const pricing = parseProductPricing(raw);
    if (!pricing) return NextResponse.json({ error: "A configuração do preço do título está inválida." }, { status: 503, headers });
    priceCents = pricing.pixPremioTitleCents;
  }
  return NextResponse.json({ priceCents, currency: "BRL" }, { headers });
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.status !== "ACTIVE" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe uma chave de idempotência válida." }, { status: 400, headers });

  try {
    const paymentKey = "pix-premio-payment-" + createHash("sha256").update(parsed.data.idempotencyKey).digest("hex");
    const purchase = await authPrisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} AND "role" = 'CASHIER' FOR UPDATE`;
      const existing = await tx.purchase.findUnique({
        where: { idempotencyKey: parsed.data.idempotencyKey },
        include: { payment: true },
      });
      if (existing) {
        if (existing.productCode !== "PIX_PREMIO" || existing.cashierId !== user.id || existing.paymentMethod !== "PIX" || existing.totalCents < 100) {
          throw new Error("PIX_PREMIO_PURCHASE_IDEMPOTENCY_CONFLICT");
        }
        if (!existing.payment || existing.payment.provider !== "MERCADO_PAGO" || existing.payment.amountCents !== existing.totalCents) {
          throw new Error("PIX_PREMIO_PURCHASE_PAYMENT_INVARIANT");
        }
        return existing;
      }
      const pendingRemittance = await tx.cashierRemittanceCharge.findFirst({
        where: { cashierId: user.id, status: "PENDING" },
        select: { id: true },
      });
      if (pendingRemittance) throw new Error("CASHIER_FINANCIAL_BLOCKED");

      const pricingSetting = await tx.setting.findUnique({ where: { key: "product_pricing" } });
      let priceCents = DEFAULT_PRODUCT_PRICING.pixPremioTitleCents;
      if (pricingSetting) { let raw: unknown; try { raw = JSON.parse(pricingSetting.value); } catch { throw new Error("PIX_PREMIO_PRICING_INVALID"); } const pricing = parseProductPricing(raw); if (!pricing) throw new Error("PIX_PREMIO_PRICING_INVALID"); priceCents = pricing.pixPremioTitleCents; }
      const cashier = await tx.user.findUnique({
        where: { id: user.id }, select: { id: true, role: true, status: true, storeId: true },
      });
      if (!cashier || cashier.role !== "CASHIER" || cashier.status !== "ACTIVE" || !cashier.storeId) {
        throw new Error("PIX_PREMIO_CASHIER_NOT_ELIGIBLE");
      }
      return tx.purchase.create({
        data: {
          cashierId: user.id,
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
    }, { isolationLevel: "Serializable" });

    if (purchase.status === "CONFIRMED" && purchase.payment?.status === "CONFIRMED") {
      return NextResponse.json({ purchase: { id: purchase.id, status: purchase.status, totalCents: purchase.totalCents }, paymentActionRequired: false }, { status: 200, headers });
    }
    const payment = purchase.payment;
    if (!payment) throw new Error("PIX_PREMIO_PURCHASE_PAYMENT_INVARIANT");
    const checkout = payment.providerPaymentId
      ? await getPixOrder(payment.providerPaymentId)
      : await createPixOrder({
          purchaseId: purchase.id,
          paymentIdempotencyKey: payment.idempotencyKey,
          playerId: user.id,
          amountCents: purchase.totalCents,
          productCode: "PIX_PREMIO",
        });
    if (!checkout) return NextResponse.json({
      error: "O Mercado Pago não está configurado para gerar a cobrança.",
      code: "PIX_CHECKOUT_UNAVAILABLE", purchaseId: purchase.id,
    }, { status: 503, headers });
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
      error: "O Mercado Pago ainda não disponibilizou o QR Code. Tente novamente com a mesma chave de idempotência.",
      code: "PIX_QR_NOT_READY", purchaseId: purchase.id,
    }, { status: 502, headers });
    return NextResponse.json({
      purchase: { id: purchase.id, status: purchase.status, totalCents: purchase.totalCents, currency: "BRL" },
      pixCheckout: { copyPaste: saved.pixCopyPaste, qrCodeBase64: saved.pixQrCodeBase64, ticketUrl: saved.pixTicketUrl },
      paymentActionRequired: true,
      message: "Cobrança Pix criada. O título só será emitido após confirmação efetiva do Mercado Pago.",
    }, { status: 201, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "PIX_PREMIO_PURCHASE_IDEMPOTENCY_CONFLICT") return NextResponse.json({ error: "A chave de idempotência já foi usada em outra operação.", code }, { status: 409, headers });
    if (code === "CASHIER_FINANCIAL_BLOCKED") return NextResponse.json({ error: "A conta do cambista está bloqueada até a quitação integral do repasse.", code }, { status: 409, headers });
    if (code === "PIX_PREMIO_CASHIER_NOT_ELIGIBLE") return NextResponse.json({ error: "O operador não está habilitado para emitir títulos.", code }, { status: 403, headers });
    return NextResponse.json({ error: "Não foi possível preparar a cobrança Pix agora. Tente novamente com a mesma chave de idempotência." }, { status: 502, headers });
  }
}
