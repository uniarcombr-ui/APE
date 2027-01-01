import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  settingFindUnique: vi.fn(),
  purchaseFindUnique: vi.fn(),
  purchaseCreate: vi.fn(),
  paymentUpdate: vi.fn(),
  createPixOrder: vi.fn(),
  getPixOrder: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authPrisma: {
    setting: { findUnique: mocks.settingFindUnique },
    payment: { update: mocks.paymentUpdate },
    $transaction: mocks.transaction,
  },
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
}));
vi.mock("@/modules/payments/mercado-pago", () => ({
  createPixOrder: mocks.createPixOrder,
  getPixOrder: mocks.getPixOrder,
}));

import { GET, POST } from "./route";

function request(method: "GET" | "POST", body?: unknown, origin = "https://example.test") {
  return new NextRequest("https://example.test/api/player/pix-premio/purchases", {
    method,
    headers: {
      host: "example.test", origin,
      ...(method === "POST" ? { "content-type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

describe("/api/player/pix-premio/purchases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "player-1", role: "PLAYER", mustChangePassword: false });
    mocks.settingFindUnique.mockResolvedValue(null);
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ purchase: { findUnique: mocks.purchaseFindUnique, create: mocks.purchaseCreate } }));
  });

  it("rejects non-player sessions", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "seller-1", role: "CASHIER", mustChangePassword: false });
    const response = await POST(request("POST", { idempotencyKey: "player-pix-premio-key-0001" }));
    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("creates a direct player-owned purchase and Mercado Pago checkout", async () => {
    mocks.purchaseFindUnique.mockResolvedValue(null);
    mocks.purchaseCreate.mockResolvedValue({
      id: "purchase-player", status: "PENDING_PAYMENT", totalCents: 500,
      payment: { id: "payment-player", provider: "MERCADO_PAGO", providerPaymentId: null, idempotencyKey: "mp-key" },
    });
    mocks.createPixOrder.mockResolvedValue({
      orderId: "mp-order", qrCode: "pix-copy-paste", qrCodeBase64: "cXJjb2Rl",
      ticketUrl: "https://example.test/ticket", status: "pending", statusDetail: "pending",
    });
    mocks.paymentUpdate.mockResolvedValue({
      pixCopyPaste: "pix-copy-paste", pixQrCodeBase64: "cXJjb2Rl", pixTicketUrl: "https://example.test/ticket",
    });

    const response = await POST(request("POST", { idempotencyKey: "player-pix-premio-key-0001" }));
    expect(response.status).toBe(201);
    expect(mocks.purchaseCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        playerId: "player-1", productCode: "PIX_PREMIO", paymentMethod: "PIX",
        totalCents: 500, cashierId: undefined,
      }),
    }));
    expect(mocks.createPixOrder).toHaveBeenCalledWith(expect.objectContaining({
      purchaseId: "purchase-player", payerId: "player-1", productCode: "PIX_PREMIO",
    }));
    expect(await response.json()).toMatchObject({
      paymentActionRequired: true, pixCheckout: { copyPaste: "pix-copy-paste" },
    });
  });

  it("rejects cross-origin requests", async () => {
    const response = await POST(request("POST", { idempotencyKey: "player-pix-premio-key-0001" }, "https://attacker.test"));
    expect(response.status).toBe(403);
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
  });
});
