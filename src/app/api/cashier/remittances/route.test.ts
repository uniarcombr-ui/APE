import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  count: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
  authPrisma: { cashierRemittanceCharge: { count: mocks.count, findMany: mocks.findMany } },
}));

import { GET } from "./route";

function request(page = "1") {
  return new NextRequest("https://example.test/api/cashier/remittances?page=" + page);
}

describe("GET cashier remittances", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "cashier-1", role: "CASHIER", mustChangePassword: false });
    mocks.count.mockResolvedValue(1);
    mocks.findMany.mockResolvedValue([{
      id: "charge-1", settlementId: "settlement-1", amountCents: 5000, status: "PENDING",
      provider: "MERCADO_PAGO", providerStatus: null, pixCopyPaste: "000201", pixQrCodeBase64: "base64",
      pixTicketUrl: null, createdAt: new Date("2026-12-28T12:00:00.000Z"),
      confirmedAt: null, manuallyConfirmedAt: null,
    }]);
  });

  it("requires an authenticated cashier", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    mocks.getSessionUser.mockResolvedValue({ id: "player-1", role: "PLAYER", mustChangePassword: false });
    expect((await GET(request())).status).toBe(403);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("returns pending charges and the product block state", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      charges: [{ id: "charge-1", status: "PENDING", pixCopyPaste: "000201" }],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      superSenaBlocked: true,
    });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { cashierId: "cashier-1", productCode: "SUPER_SENA" },
    }));
  });

  it("rejects invalid pagination", async () => {
    expect((await GET(request("0"))).status).toBe(400);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
