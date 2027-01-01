import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  transaction: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  auditCreate: vi.fn(),
  encryptStorePixKey: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
  authPrisma: { $transaction: mocks.transaction },
}));
vi.mock("@/lib/wallet/store-pix-key", () => ({ encryptStorePixKey: mocks.encryptStorePixKey }));

import { PATCH } from "./route";

function request(body: unknown, origin = "https://example.test") {
  return new NextRequest("https://example.test/api/admin/cashiers/cashier-1/pix-key", {
    method: "PATCH",
    headers: {
      cookie: "meu_vale_pix_session=session-token",
      origin,
      host: "example.test",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ cashierId: "cashier-1" }) };

describe("PATCH admin cashier Pix key", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "admin-1", role: "ADMIN", mustChangePassword: false });
    mocks.findUnique.mockResolvedValue({ id: "cashier-1", role: "CASHIER", status: "ACTIVE", username: "vendedor.01" });
    mocks.update.mockResolvedValue({});
    mocks.auditCreate.mockResolvedValue({});
    mocks.encryptStorePixKey.mockReturnValue("encrypted-pix-key");
    mocks.transaction.mockImplementation(async (callback) => callback({
      user: { findUnique: mocks.findUnique, update: mocks.update },
      auditEvent: { create: mocks.auditCreate },
    }));
  });

  it("rejects unauthenticated and non-admin users", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    expect((await PATCH(request({ pixKey: "52998224725", pixKeyType: "CPF" }), context)).status).toBe(401);
    mocks.getSessionUser.mockResolvedValue({ id: "seller-1", role: "CASHIER", mustChangePassword: false });
    expect((await PATCH(request({ pixKey: "52998224725", pixKeyType: "CPF" }), context)).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects invalid keys without changing the account", async () => {
    const response = await PATCH(request({ pixKey: "invalid", pixKeyType: "CPF" }), context);
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("updates only an active CASHIER and audits the masked key", async () => {
    const response = await PATCH(request({ pixKey: "52998224725", pixKeyType: "CPF" }), context);
    expect(response.status).toBe(200);
    expect(mocks.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "cashier-1" },
      select: { id: true, role: true, status: true, username: true },
    }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "cashier-1" },
      data: expect.objectContaining({ pixKeyEncrypted: "encrypted-pix-key", pixKeyType: "CPF" }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ actorId: "admin-1", action: "CASHIER_PIX_KEY_REGISTERED" }),
    }));
    expect(JSON.stringify(await response.json())).not.toContain("52998224725");
  });

  it("does not update a missing or inactive cashier", async () => {
    mocks.findUnique.mockResolvedValue(null);
    expect((await PATCH(request({ pixKey: "52998224725", pixKeyType: "CPF" }), context)).status).toBe(404);
    mocks.findUnique.mockResolvedValue({ id: "cashier-1", role: "CASHIER", status: "INACTIVE", username: "vendedor.01" });
    expect((await PATCH(request({ pixKey: "52998224725", pixKeyType: "CPF" }), context)).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
