import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ getSessionUser: vi.fn(), purchaseFindFirst: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ authPrisma: { purchase: { findFirst: mocks.purchaseFindFirst } }, getSessionUser: mocks.getSessionUser, SESSION_COOKIE: "meu_vale_pix_session" }));
import { GET } from "./route";
function request(token = "session-token") { return new NextRequest("https://example.test/api/player/purchases/purchase-12345678/receipt", { headers: token ? { cookie: "meu_vale_pix_session=" + token } : {} }); }
const context = { params: Promise.resolve({ purchaseId: "purchase-12345678" }) };
const confirmedPurchase = () => ({
  id: "purchase-12345678", createdAt: new Date(), playerId: "player-1", cashierId: "cashier-1",
  status: "CONFIRMED", paymentMethod: "PIX", totalCents: 200, currency: "BRL",
  receiptCode: "SQ-12345678", confirmedAt: new Date("2026-10-25T12:00:00.000Z"),
  payment: { status: "CONFIRMED", confirmedAt: new Date("2026-10-25T12:00:00.000Z") },
  participations: [{
    round: { code: "JN-20261101-1230", resultAt: new Date("2026-11-01T12:30:00.000Z") },
    numericLines: [
      { numberValue: "000007", tensCents: 100, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 },
    ],
  }],
});
describe("GET purchase receipt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "cashier-1", username: "cashier", role: "CASHIER", status: "ACTIVE", mustChangePassword: false });
    mocks.purchaseFindFirst.mockResolvedValue(confirmedPurchase());
  });
  it("allows a player to read only their own confirmed receipt", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "player-1", username: "player", role: "PLAYER", status: "ACTIVE", mustChangePassword: false });
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(mocks.purchaseFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "purchase-12345678", playerId: "player-1" },
    }));
  });
  it("does not expose another player's receipt", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "other-player", username: "other", role: "PLAYER", status: "ACTIVE", mustChangePassword: false });
    mocks.purchaseFindFirst.mockResolvedValue(null);
    expect((await GET(request(), context)).status).toBe(404);
    expect(mocks.purchaseFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "purchase-12345678", playerId: "other-player" },
    }));
  });
  it("refuses receipt reprints after seven days", async () => {
    mocks.purchaseFindFirst.mockResolvedValue({ ...confirmedPurchase(), createdAt: new Date(Date.now() - 8 * 86400000) });
    expect((await GET(request(), context)).status).toBe(410);
  });
  it("rejects title issuance data when the purchase has more than one lucky number", async () => {
    const purchase = confirmedPurchase();
    purchase.participations[0]!.numericLines.push({
      numberValue: "123456", tensCents: 0, hundredsCents: 0, milharCents: 0, quinaCents: 0, senaCents: 500,
    });
    mocks.purchaseFindFirst.mockResolvedValue(purchase);
    const response = await GET(request(), context);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: "Os dados do Título de Capitalização não passaram na validação.",
    });
  });
  it("returns only numeric entries for a confirmed purchase", async () => {
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store, private");
    expect(await response.json()).toMatchObject({ receipt: {
      receiptCode: "SQ-12345678",
      totalCents: 200,
      entries: [{ numberValue: "000007", stakeCents: 500 }],
      title: {
        productName: "SUPER SENA",
        documentType: "TÍTULO DE CAPITALIZAÇÃO",
        luckyNumber: "000007",
        qrPayload: "https://loteriasupersena.com.br/verificar-recibo/SQ-12345678",
      },
    } });
  });
});
