import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  listByReference: vi.fn(),
  listByQrCode: vi.fn(),
  processWebhook: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authPrisma: { storeBilling: { findMany: mocks.findMany } },
}));
vi.mock("@/modules/payments/asaas", () => ({
  listAsaasPaymentsByExternalReference: mocks.listByReference,
  listAsaasPaymentsByQrCode: mocks.listByQrCode,
}));
vi.mock("@/app/api/payments/asaas/webhook/route", () => ({
  POST: mocks.processWebhook,
}));

import { POST } from "./route";

const reconciliationToken = "r".repeat(40);
const webhookToken = "w".repeat(40);

function request(token = reconciliationToken) {
  return new Request("https://example.test/api/internal/asaas/billing/reconcile", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  }) as never;
}

describe("Asaas billing polling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ASAAS_RECONCILIATION_TOKEN", reconciliationToken);
    vi.stubEnv("ASAAS_PIX_ENTRY_WEBHOOK_TOKEN", webhookToken);
    mocks.findMany.mockResolvedValue([{
      id: "billing-1",
      amountCents: 12550,
      externalReference: "store-billing-1",
      providerQrCodeId: null,
    }]);
    mocks.listByReference.mockResolvedValue([{
      id: "payment-1",
      externalReference: "store-billing-1",
      billingType: "PIX",
      status: "RECEIVED",
      value: 125.5,
    }]);
    mocks.listByQrCode.mockResolvedValue([]);
    mocks.processWebhook.mockResolvedValue({
      ok: true,
      json: async () => ({ received: true, outcome: "BILLING_PAID" }),
    });
  });

  it("rejects unauthorized calls before querying Asaas", async () => {
    const response = await POST(request("invalid"));
    expect(response.status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.listByReference).not.toHaveBeenCalled();
  });

  it("passes a matching payment to the canonical webhook processor", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, checked: 1, confirmed: 1, errors: 0 });
    expect(mocks.processWebhook).toHaveBeenCalledTimes(1);
    const internalRequest = mocks.processWebhook.mock.calls[0][0] as Request;
    expect(internalRequest.headers.get("asaas-access-token")).toBe(webhookToken);
    expect(await internalRequest.json()).toEqual({
      id: "platform_poll_store_billing_payment-1",
      event: "PAYMENT_RECEIVED",
      payment: { id: "payment-1" },
    });
  });

  it("does not guess when multiple provider payments match", async () => {
    mocks.listByReference.mockResolvedValueOnce([
      { id: "payment-a", externalReference: "store-billing-1", billingType: "PIX", status: "RECEIVED", value: 125.5 },
      { id: "payment-b", externalReference: "store-billing-1", billingType: "PIX", status: "RECEIVED", value: 125.5 },
    ]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: false, checked: 1, confirmed: 0, errors: 1 });
    expect(mocks.processWebhook).not.toHaveBeenCalled();
  });

  it("does not call the confirmation processor for a pending or mismatched payment", async () => {
    mocks.listByReference.mockResolvedValueOnce([{
      id: "payment-1",
      externalReference: "store-billing-1",
      billingType: "PIX",
      status: "PENDING",
      value: 125.5,
    }]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, checked: 1, confirmed: 0, errors: 0 });
    expect(mocks.processWebhook).not.toHaveBeenCalled();
  });

  it("fails closed when the canonical webhook is not configured", async () => {
    vi.stubEnv("ASAAS_PIX_ENTRY_WEBHOOK_TOKEN", "");
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
