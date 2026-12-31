import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  createNumericPurchase: vi.fn(),
  createPixOrder: vi.fn(),
  getPixOrder: vi.fn(),
  purchaseFindMany: vi.fn(),
  paymentUpdate: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authPrisma: {
    purchase: { findMany: mocks.purchaseFindMany },
    payment: { update: mocks.paymentUpdate },
  },
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
}));
vi.mock("@/modules/purchases/create-numeric-purchase", () => ({
  createNumericPurchase: mocks.createNumericPurchase,
}));
vi.mock("@/modules/payments/mercado-pago", () => ({
  createPixOrder: mocks.createPixOrder,
  getPixOrder: mocks.getPixOrder,
}));

import { GET, POST } from "./route";

function request(method: "GET" | "POST", body?: unknown, origin = "https://example.test") {
  return new NextRequest("https://example.test/api/player/purchases", {
    method,
    headers: {
      host: "example.test",
      origin,
      ...(method === "POST" ? { "content-type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

describe("/api/player/purchases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({
      id: "player-1", role: "PLAYER", status: "ACTIVE", mustChangePassword: false,
    });
    mocks.purchaseFindMany.mockResolvedValue([]);
  });

  it("rejects a cross-origin checkout before accessing the session", async () => {
    const response = await POST(request("POST", { idempotencyKey: "player-purchase-key-0001" }, "https://attacker.test"));
    expect(response.status).toBe(403);
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
    expect(mocks.createNumericPurchase).not.toHaveBeenCalled();
  });

  it("rejects non-player sessions", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "seller-1", role: "CASHIER", mustChangePassword: false });
    const response = await GET(request("GET"));
    expect(response.status).toBe(403);
    expect(mocks.purchaseFindMany).not.toHaveBeenCalled();
  });

  it("limits purchase history to the authenticated player's own records", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(mocks.purchaseFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { playerId: "player-1" },
      take: 100,
    }));
  });

  it("creates a Pix checkout for the authenticated player with the supplied idempotency key", async () => {
    mocks.createNumericPurchase.mockResolvedValue({
      id: "purchase-1", status: "PENDING_PAYMENT", totalCents: 500,
      payment: { id: "payment-1", provider: "MERCADO_PAGO", providerPaymentId: null, idempotencyKey: "pix-payment:key-0000000001" },
    });
    mocks.createPixOrder.mockResolvedValue({
      orderId: "mp-order-1", qrCode: "pix-copy-paste", qrCodeBase64: "cXJjb2Rl", ticketUrl: "https://example.test/ticket",
      status: "pending", statusDetail: "pending",
    });
    mocks.paymentUpdate.mockResolvedValue({
      pixCopyPaste: "pix-copy-paste", pixQrCodeBase64: "cXJjb2Rl", pixTicketUrl: "https://example.test/ticket",
    });

    const response = await POST(request("POST", { idempotencyKey: "player-purchase-key-0001" }));
    expect(response.status).toBe(201);
    expect(mocks.createNumericPurchase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      idempotencyKey: "player-purchase-key-0001",
      playerId: "player-1",
      paymentMethod: "PIX",
      paymentProvider: "MERCADO_PAGO",
    }));
    expect(mocks.createPixOrder).toHaveBeenCalledWith(expect.objectContaining({
      purchaseId: "purchase-1",
      payerId: "player-1",
      amountCents: 500,
    }));
    expect(await response.json()).toMatchObject({
      purchaseId: "purchase-1",
      paymentActionRequired: true,
      pixCheckout: { copyPaste: "pix-copy-paste" },
    });
  });
});
