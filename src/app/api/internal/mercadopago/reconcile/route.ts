import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { authPrisma } from "@/lib/auth/session";
import { reconcilePixPaymentFromProvider } from "@/modules/payments/reconcile-pix-payment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorized(request: NextRequest) {
  const expected = process.env.MERCADOPAGO_RECONCILIATION_TOKEN?.trim();
  const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || expected.length < 32 || !received) return false;
  const left = Buffer.from(received), right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Periodically reconciles stale pending Mercado Pago orders. It never creates
 * charges: it only re-reads canonical provider state and delegates approval to
 * the same idempotent transaction used by the webhook and cashier polling.
 */
export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const staleBefore = new Date(Date.now() - 15_000);
  const payments = await authPrisma.payment.findMany({
    where: {
      provider: "MERCADO_PAGO",
      status: "PENDING",
      providerPaymentId: { not: null },
      updatedAt: { lt: staleBefore },
      purchase: { status: "PENDING_PAYMENT" },
    },
    select: { id: true, updatedAt: true },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: 100,
  });

  let checked = 0, confirmed = 0, stillPending = 0, terminal = 0, manualReview = 0, errors = 0;
  for (const payment of payments) {
    const claimTime = new Date();
    const claim = await authPrisma.payment.updateMany({
      where: { id: payment.id, provider: "MERCADO_PAGO", status: "PENDING", updatedAt: payment.updatedAt },
      data: { updatedAt: claimTime },
    });
    if (claim.count !== 1) continue;
    checked++;
    try {
      const outcome = await reconcilePixPaymentFromProvider(authPrisma, payment.id);
      if (outcome === "confirmed" || outcome === "already_confirmed") confirmed++;
      else if (outcome === "still_pending") stillPending++;
      else if (outcome === "late_or_unavailable") manualReview++;
      else if (outcome === "terminal" || outcome === "not_pending") terminal++;
    } catch {
      errors++;
    }
  }

  return NextResponse.json({
    success: errors === 0, checked, confirmed, stillPending, terminal, manualReview, errors,
  }, { status: errors === 0 ? 200 : 207, headers: { "Cache-Control": "no-store" } });
}
