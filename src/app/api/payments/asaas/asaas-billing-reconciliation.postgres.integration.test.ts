import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { authPrisma } from "@/lib/auth/session";

const provider = vi.hoisted(() => ({
  getPayment: vi.fn(),
  listByReference: vi.fn(),
  listByQrCode: vi.fn(),
}));

vi.mock("@/modules/payments/asaas", () => ({
  getAsaasPayment: provider.getPayment,
  listAsaasPaymentsByExternalReference: provider.listByReference,
  listAsaasPaymentsByQrCode: provider.listByQrCode,
}));

import { POST as webhook } from "./webhook/route";
import { POST as reconcile } from "@/app/api/internal/asaas/billing/reconcile/route";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL Asaas billing webhook/polling concurrency", () => {
  const suffix = randomUUID();
  const adminId = `it-asaas-admin-${suffix}`;
  const storeId = `it-asaas-store-${suffix}`;
  const batchId = `it-asaas-batch-${suffix}`;
  const couponId = `it-asaas-coupon-${suffix}`;
  const billingId = `it-asaas-billing-${suffix}`;
  const externalReference = `it-asaas-billing-ref-${suffix}`;
  const paymentId = `it-asaas-payment-${suffix}`;
  const webhookToken = "w".repeat(40);
  const reconciliationToken = "r".repeat(40);

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
    const parsed = new URL(process.env.DATABASE_URL);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname) ||
        parsed.pathname.replace(/^\//, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run Asaas billing integration tests outside local meuvalepix_test");
    }

    vi.stubEnv("ASAAS_PIX_ENTRY_WEBHOOK_TOKEN", webhookToken);
    vi.stubEnv("ASAAS_RECONCILIATION_TOKEN", reconciliationToken);

    await authPrisma.user.create({
      data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "ADMIN" },
    });
    await authPrisma.store.create({
      data: {
        id: storeId, name: "Asaas concurrency integration", commissionRateBasisPoints: 0,
        adminUserId: adminId, outstandingCouponCount: 1,
      },
    });
    await authPrisma.couponBatch.create({
      data: {
        id: batchId, storeId, sequenceNumber: 1, batchSize: 1, winnersPerBatch: 1,
      },
    });
    await authPrisma.coupon.create({
      data: {
        id: couponId, publicCode: `IT-${suffix}`, idempotencyKey: `it-coupon-${suffix}`,
        storeId, issuedById: adminId, batchId, numberInBatch: 1,
        purchaseAmountCents: 500, commissionRateBasisPoints: 0, platformFeeCents: 0,
      },
    });
    await authPrisma.storeBilling.create({
      data: {
        id: billingId, storeId, periodKey: `it-${suffix}`, amountCents: 12550,
        idempotencyKey: `it-billing-${suffix}`, externalReference,
        couponLinks: { create: [{ couponId }] },
      },
    });

    provider.getPayment.mockResolvedValue({
      id: paymentId, status: "RECEIVED", billingType: "PIX",
      value: 125.5, externalReference,
    });
    provider.listByReference.mockResolvedValue([{
      id: paymentId, status: "RECEIVED", billingType: "PIX",
      value: 125.5, externalReference,
    }]);
    provider.listByQrCode.mockResolvedValue([]);
  });

  afterAll(async () => {
    await authPrisma.storeBillingCoupon.deleteMany({ where: { billingId } });
    await authPrisma.storeBilling.deleteMany({ where: { id: billingId } });
    await authPrisma.coupon.deleteMany({ where: { id: couponId } });
    await authPrisma.couponBatch.deleteMany({ where: { id: batchId } });
    await authPrisma.store.deleteMany({ where: { id: storeId } });
    await authPrisma.user.deleteMany({ where: { id: adminId } });
  });

  it("applies one payment and releases the linked store counter once when webhook and polling race", async () => {
    const eventRequest = new Request("https://example.test/api/payments/asaas/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "asaas-access-token": webhookToken },
      body: JSON.stringify({
        id: `evt-webhook-${suffix}`, event: "PAYMENT_RECEIVED", payment: { id: paymentId },
      }),
    }) as never;
    const pollingRequest = new Request("https://example.test/api/internal/asaas/billing/reconcile", {
      method: "POST",
      headers: { authorization: `Bearer ${reconciliationToken}` },
    }) as never;

    const responses = await Promise.all([webhook(eventRequest), reconcile(pollingRequest)]);
    expect(responses.map((response) => response.status).every((status) => status === 200 || status === 503)).toBe(true);

    // A retry after a serialization race must converge on the already-paid row.
    const retry = await webhook(new Request("https://example.test/api/payments/asaas/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "asaas-access-token": webhookToken },
      body: JSON.stringify({
        id: `evt-webhook-retry-${suffix}`, event: "PAYMENT_RECEIVED", payment: { id: paymentId },
      }),
    }) as never);
    expect(retry.status).toBe(200);

    const [billing, store, eventCount] = await Promise.all([
      authPrisma.storeBilling.findUniqueOrThrow({ where: { id: billingId } }),
      authPrisma.store.findUniqueOrThrow({ where: { id: storeId } }),
      authPrisma.asaasWebhookEvent.count({
        where: { providerEventId: { in: [`evt-webhook-${suffix}`, `evt-webhook-retry-${suffix}`] } },
      }),
    ]);
    expect(billing.status).toBe("PAID");
    expect(billing.providerPaymentId).toBe(paymentId);
    expect(billing.paidAt).not.toBeNull();
    expect(store.outstandingCouponCount).toBe(0);
    expect(eventCount).toBeGreaterThanOrEqual(1);
  });
});
