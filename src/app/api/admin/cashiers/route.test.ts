import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findMany: vi.fn(),
  storeFindMany: vi.fn(),
  storeFindUnique: vi.fn(),
  transaction: vi.fn(),
  create: vi.fn(),
  auditCreate: vi.fn(),
  hashPassword: vi.fn(),
  encryptStorePixKey: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
  authPrisma: {
    user: { findMany: mocks.findMany },
    store: { findMany: mocks.storeFindMany },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/auth/password", () => ({ hashPassword: mocks.hashPassword }));
vi.mock("@/lib/wallet/store-pix-key", () => ({ encryptStorePixKey: mocks.encryptStorePixKey }));
vi.mock("@/generated/prisma/client", () => ({
  Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } },
}));

import { GET, POST } from "./route";

function request(method: "GET" | "POST" = "GET", body?: unknown, origin = "https://example.test") {
  return new NextRequest("https://example.test/api/admin/cashiers", {
    method,
    headers: {
      cookie: "meu_vale_pix_session=session-token",
      origin,
      host: "example.test",
      ...(method === "POST" ? { "content-type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

const validInput = {
  fullName: "Vendedor Exemplo",
  username: "vendedor.01",
  password: "senha-inicial-123",
  whatsapp: "(77) 99999-0000",
  storeId: "store-1",
  pixKey: "52998224725",
  pixKeyType: "CPF",
};

describe("admin cashiers API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "admin-1", role: "ADMIN", mustChangePassword: false });
    mocks.findMany.mockResolvedValue([]);
    mocks.storeFindMany.mockResolvedValue([{ id: "store-1", name: "Loja Central" }]);
    mocks.storeFindUnique.mockResolvedValue({ id: "store-1", status: "ACTIVE" });
    mocks.hashPassword.mockResolvedValue("password-hash");
    mocks.encryptStorePixKey.mockReturnValue("encrypted-pix-key");
    mocks.create.mockResolvedValue({
      id: "cashier-1", username: "vendedor.01", fullName: "Vendedor Exemplo",
      whatsapp: "77999990000", status: "ACTIVE", pixKeyMasked: "••••••4725",
      pixKeyType: "CPF", createdAt: new Date("2027-01-01T12:00:00.000Z"),
    });
    mocks.auditCreate.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (callback) => callback({
      user: { create: mocks.create },
      store: { findUnique: mocks.storeFindUnique },
      auditEvent: { create: mocks.auditCreate },
    }));
  });

  it("lists only the selected safe cashier fields for an administrator", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { role: "CASHIER" },
      select: expect.objectContaining({ pixKeyMasked: true, pixKeyType: true, storeId: true }),
    }));
    expect(mocks.storeFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "ACTIVE" } }));
    expect((await response.json()).stores).toEqual([{ id: "store-1", name: "Loja Central" }]);
  });

  it("rejects unauthenticated and non-admin access", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    mocks.getSessionUser.mockResolvedValue({ id: "cashier-1", role: "CASHIER", mustChangePassword: false });
    expect((await GET(request())).status).toBe(403);
  });

  it("rejects cross-origin creation before accessing the session", async () => {
    const response = await POST(request("POST", validInput, "https://attacker.test"));
    expect(response.status).toBe(403);
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
  });

  it("rejects invalid Pix key data without creating an account", async () => {
    const response = await POST(request("POST", { ...validInput, pixKey: "not-a-cpf" }));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("creates a cashier with hashed credentials, encrypted Pix key and an audit event", async () => {
    const response = await POST(request("POST", validInput));
    expect(response.status).toBe(201);
    expect(mocks.hashPassword).toHaveBeenCalledWith(validInput.password);
    expect(mocks.encryptStorePixKey).toHaveBeenCalledWith(validInput.pixKey);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        username: "vendedor.01",
        role: "CASHIER",
        status: "ACTIVE",
        storeId: "store-1",
        mustChangePassword: true,
        passwordHash: "password-hash",
        pixKeyEncrypted: "encrypted-pix-key",
      }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ actorId: "admin-1", action: "CASHIER_CREATED", metadata: expect.objectContaining({ storeId: "store-1" }) }),
    }));
    const body = await response.json();
    expect(body.cashier.pixKeyMasked).toBe("••••••4725");
    expect(JSON.stringify(body)).not.toContain(validInput.pixKey);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });

  it("rejects an inactive store before creating the cashier", async () => {
    mocks.storeFindUnique.mockResolvedValue({ id: "store-1", status: "BLOCKED" });
    const response = await POST(request("POST", validInput));
    expect(response.status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("maps duplicate usernames to a conflict response", async () => {
    mocks.transaction.mockRejectedValue({ code: "P2002" });
    const response = await POST(request("POST", validInput));
    expect(response.status).toBe(409);
  });
});
