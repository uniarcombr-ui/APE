import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  reconcile: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authPrisma: { payment: { findMany: mocks.findMany, updateMany: mocks.updateMany } },
}));
vi.mock("@/modules/payments/reconcile-pix-payment", () => ({
  reconcilePixPaymentFromProvider: mocks.reconcile,
}));

import { POST } from "./route";

const token = "m".repeat(40);
function request(value = token) {
  return new NextRequest("https://example.test/api/internal/mercadopago/reconcile", {
    method: "POST",
    headers: value ? { authorization: `Bearer ${value}` } : {},
  });
}

describe("Mercado Pago scheduled reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("MERCADOPAGO_RECONCILIATION_TOKEN", token);
    mocks.findMany.mockResolvedValue([{ id: "payment-1", updatedAt: new Date("2026-12-31T10:00:00Z") }]);
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.reconcile.mockResolvedValue("confirmed");
  });

  it("rejects missing or invalid worker credentials", async () => {
    expect((await POST(request("wrong"))).status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("claims stale pending payments and delegates to the canonical idempotent reconciler", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, checked: 1, confirmed: 1, errors: 0 });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        provider: "MERCADO_PAGO", status: "PENDING",
        providerPaymentId: { not: null },
        purchase: { status: "PENDING_PAYMENT" },
      }),
      take: 100,
    }));
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "payment-1", provider: "MERCADO_PAGO", status: "PENDING" }),
      data: { updatedAt: expect.any(Date) },
    }));
    expect(mocks.reconcile).toHaveBeenCalledWith(expect.anything(), "payment-1");
  });

  it("does not reconcile a payment claimed by another worker", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 0, confirmed: 0 });
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });

  it("reports provider errors and continues processing other payments", async () => {
    mocks.findMany.mockResolvedValue([
      { id: "payment-1", updatedAt: new Date("2026-12-31T10:00:00Z") },
      { id: "payment-2", updatedAt: new Date("2026-12-31T10:01:00Z") },
    ]);
    mocks.reconcile.mockRejectedValueOnce(new Error("provider unavailable")).mockResolvedValueOnce("still_pending");
    const response = await POST(request());
    expect(response.status).toBe(207);
    expect(await response.json()).toMatchObject({ success: false, checked: 2, stillPending: 1, errors: 1 });
  });
});
