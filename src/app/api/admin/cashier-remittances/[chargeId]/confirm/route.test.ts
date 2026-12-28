import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findUnique: vi.fn(),
  settle: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
  authPrisma: { cashierRemittanceCharge: { findUnique: mocks.findUnique } },
}));
vi.mock("@/modules/cashier-remittance", () => ({ settleCashierRemittance: mocks.settle }));

import { POST } from "./route";

function request(body: unknown) {
  return new NextRequest("https://example.test/api/admin/cashier-remittances/charge-1/confirm", {
    method: "POST",
    headers: { origin: "https://example.test", host: "example.test", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ chargeId: "charge-1" }) };

describe("POST admin cashier remittance confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "admin-1", role: "ADMIN", mustChangePassword: false });
    mocks.findUnique.mockResolvedValue({ id: "charge-1", productCode: "SUPER_SENA", amountCents: 5000, status: "PENDING" });
    mocks.settle.mockResolvedValue({ outcome: "paid", chargeId: "charge-1", releasedCommissionEntries: 1 });
  });

  it("requires an administrator", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "cashier-1", role: "CASHIER", mustChangePassword: false });
    expect((await POST(request({ receivedAmountCents: 5000 }), context)).status).toBe(403);
    expect(mocks.settle).not.toHaveBeenCalled();
  });

  it("rejects partial receipt", async () => {
    const response = await POST(request({ receivedAmountCents: 4999 }), context);
    expect(response.status).toBe(409);
    expect(mocks.settle).not.toHaveBeenCalled();
  });

  it("confirms only the full amount through the central settlement service", async () => {
    const response = await POST(request({ receivedAmountCents: 5000, reference: "recibo" }), context);
    expect(response.status).toBe(200);
    expect(mocks.settle).toHaveBeenCalledWith(expect.anything(), "charge-1", {
      source: "MANUAL", adminId: "admin-1", receivedAmountCents: 5000, reference: "recibo",
    });
  });
});
