import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authPrisma } from "@/lib/auth/session";
import { listAsaasPaymentsByExternalReference, listAsaasPaymentsByQrCode } from "@/modules/payments/asaas";
import { POST as processAsaasPaymentWebhook } from "@/app/api/payments/asaas/webhook/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const expected = process.env.ASAAS_RECONCILIATION_TOKEN?.trim();
  const received = request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "");
  if (!expected || expected.length < 32 || !received) return false;
  const a = Buffer.from(received), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Polls already-created Asaas store billings. A matching provider payment is
 * handed to the exact same canonical webhook processor used by notifications;
 * this route never performs the financial state transition itself.
 */
export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const webhookToken = process.env.ASAAS_PIX_ENTRY_WEBHOOK_TOKEN?.trim();
  if (!webhookToken || webhookToken.length < 32) {
    return NextResponse.json({ error: "Webhook Asaas não configurado." }, { status: 503 });
  }

  const billings = await authPrisma.storeBilling.findMany({
    where: { status: { in: ["PENDING", "PROCESSING"] } },
    select: { id: true, amountCents: true, externalReference: true, providerQrCodeId: true },
    orderBy: { createdAt: "asc" },
    take: 100,
  });

  let checked = 0, confirmed = 0, errors = 0;
  for (const billing of billings) {
    checked++;
    try {
      const payments = billing.providerQrCodeId
        ? await listAsaasPaymentsByQrCode(billing.providerQrCodeId)
        : await listAsaasPaymentsByExternalReference(billing.externalReference);
      const matches = payments.filter((payment) =>
        payment.id
        && (!billing.providerQrCodeId || payment.pixQrCodeId === billing.providerQrCodeId)
        && payment.externalReference === billing.externalReference
        && payment.billingType === "PIX"
        && ["RECEIVED", "CONFIRMED"].includes(payment.status ?? "")
        && Number.isFinite(payment.value)
        && Math.round((payment.value ?? 0) * 100) === billing.amountCents,
      );
      if (matches.length > 1) {
        errors++;
        continue;
      }
      const payment = matches[0];
      if (!payment?.id) continue;

      // Deterministic synthetic event ID makes repeated polling idempotent.
      // The webhook handler independently fetches and validates canonical data.
      const internalRequest = new NextRequest("https://internal.invalid/api/payments/asaas/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "asaas-access-token": webhookToken,
        },
        body: JSON.stringify({
          id: "platform_poll_store_billing_" + payment.id,
          event: "PAYMENT_RECEIVED",
          payment: { id: payment.id },
        }),
      });
      const response = await processAsaasPaymentWebhook(internalRequest);
      const body = await response.json().catch(() => ({})) as { outcome?: string; duplicate?: boolean };
      if (!response.ok) {
        errors++;
        continue;
      }
      if (body.outcome === "BILLING_PAID") confirmed++;
    } catch {
      errors++;
    }
  }

  return NextResponse.json({ success: errors === 0, checked, confirmed, errors }, {
    headers: { "Cache-Control": "no-store" },
  });
}
