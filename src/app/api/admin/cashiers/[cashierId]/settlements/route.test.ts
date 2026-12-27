import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(), queryRaw: vi.fn(), userFindFirst: vi.fn(), settlementFindFirst: vi.fn(),
  purchaseAggregate: vi.fn(), purchaseFindMany: vi.fn(), commissionAggregate: vi.fn(), lineCount: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser, SESSION_COOKIE: "superquina_session",
  authPrisma: { $transaction: mocks.transaction },
}));
import { GET, POST } from "./route";

const cashierId = "cashier-123456";
const cutoff = new Date("2026-11-04T15:00:00.000Z");
const since = new Date("2026-11-03T15:00:00.000Z");
const context = { params: Promise.resolve({ cashierId }) };

describe("admin cashier settlement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "admin-1", role: "ADMIN", mustChangePassword: false });
    mocks.queryRaw.mockResolvedValue([{ now: cutoff }]);
    mocks.userFindFirst.mockResolvedValue({ id: cashierId });
    mocks.settlementFindFirst.mockResolvedValue({ settledAt: since });
    mocks.purchaseAggregate
      .mockResolvedValueOnce({ _sum: { totalCents: 10000 }, _count: { _all: 2 } })
      .mockResolvedValueOnce({ _sum: { totalCents: 5000 }, _count: { _all: 1 } })
      .mockResolvedValueOnce({ _sum: { totalCents: 0 }, _count: { _all: 0 } });
    mocks.purchaseFindMany.mockResolvedValue([
      { id: "cash-1", totalCents: 5000, commission: { cashierId, rateBasisPoints: 600, amountCents: 300 } },
      { id: "cash-2", totalCents: 5000, commission: { cashierId, rateBasisPoints: 600, amountCents: 300 } },
      { id: "pix-1", totalCents: 5000, commission: { cashierId, rateBasisPoints: 600, amountCents: 300 } },
    ]);
    mocks.commissionAggregate.mockResolvedValue({ _sum: { amountCents: 900 } });
    mocks.lineCount.mockResolvedValue(7);
    mocks.transaction.mockImplementation(async (callback) => callback({
      $queryRaw: mocks.queryRaw,
      user: { findFirst: mocks.userFindFirst },
      cashierSettlement: { findFirst: mocks.settlementFindFirst },
      purchase: { aggregate: mocks.purchaseAggregate, findMany: mocks.purchaseFindMany },
      cashierCommission: { aggregate: mocks.commissionAggregate },
      numericParticipationLine: { count: mocks.lineCount },
    }));
  });

  it("returns a read-only preview with the full gross CASH remittance", async () => {
    const request = new NextRequest(`https://example.test/api/admin/cashiers/${cashierId}/settlements`, {
      headers: { cookie: "superquina_session=session-token" },
    });
    const response = await GET(request, context);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      preview: {
        cashSalesCents: 10000, pixSalesCents: 5000, totalSalesCents: 15000,
        commissionCents: 900, netBalanceCents: 10000,
        cashierOwesPlatformCents: 10000, platformOwesCashierCents: 0,
      },
    });
  });

  it("does not allow an administrator to close a cashier period manually", async () => {
    const request = new NextRequest(`https://example.test/api/admin/cashiers/${cashierId}/settlements`, {
      method: "POST",
      headers: { cookie: "superquina_session=session-token", origin: "https://example.test", host: "example.test" },
      body: JSON.stringify({ cutoffAt: cutoff.toISOString() }),
    });
    const response = await POST(request, context);
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    expect(await response.json()).toEqual({
      error: "O fechamento do cambista é automático e ocorre diariamente às 18h. O administrador não realiza fechamento manual.",
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
