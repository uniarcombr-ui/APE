import { describe, expect, it, vi } from "vitest";
import { createNumericPurchase } from "./create-numeric-purchase";

describe("createNumericPurchase", () => {
  it("creates one server-priced R$5 Super Sena play and ignores legacy editable multiplier settings", async () => {
    const configured = { tens: 30, hundreds: 250, milhar: 2500, quina: 25000, sena: 250000 };
    const purchaseCreate = vi.fn().mockResolvedValue({
      id: "purchase-pix-1", status: "PENDING_PAYMENT", paymentMethod: "PIX", totalCents: 500,
      receiptCode: null, confirmedAt: null, participations: [],
      numericIntent: { roundCount: 1, numbers: ["000007"], allocation: { tensCents: 100, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 } },
      payment: { id: "payment-1", status: "PENDING" },
    });
    const tx = {
      purchase: { findUnique: vi.fn().mockResolvedValue(null), create: purchaseCreate },
      setting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => where.key === "numeric_prize_multipliers" ? { value: JSON.stringify(configured) } : null) },
      $queryRaw: vi.fn(),
    };
    const prisma = { setting: { findUnique: vi.fn().mockResolvedValue(null) }, $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };

    await createNumericPurchase(prisma as never, {
      idempotencyKey: "pending-custom-rules-0001", playerId: "player-1", paymentMethod: "PIX",
    });

    const data = purchaseCreate.mock.calls[0]![0].data;
    expect(data.totalCents).toBe(500);
    expect(data.numericIntent.create.roundCount).toBe(1);
    expect(data.numericIntent.create.numbers).toHaveLength(1);
    expect(data.numericIntent.create.numbers[0]).toMatch(/^\d{6}$/);
    expect(Object.values(data.numericIntent.create.allocation as Record<string, number>).reduce((sum, value) => sum + value, 0)).toBe(500);
    expect(data.numericIntent.create.ruleSnapshot).toEqual({
      version: "numeric-six-digit-five-prizes-v3", multipliers: { tens: 20, hundreds: 200, milhar: 2000, quina: 20000, sena: 200000 },
    });
    expect(data.payment.create.amountCents).toBe(500);
    expect(data).not.toHaveProperty("participations");
  });

  it("records a received CASH sale and fixed 20% commission while waiting for round allocation", async () => {
    const purchaseCreate = vi.fn().mockResolvedValue({
      id: "purchase-cash-1", status: "PENDING_PAYMENT", paymentMethod: "CASH", totalCents: 500,
      receiptCode: null, confirmedAt: null, participations: [],
      numericIntent: { roundCount: 1, numbers: ["000007"], allocation: { tensCents: 100, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 } },
      payment: null,
    });
    const commissionCreate = vi.fn().mockResolvedValue({});
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      purchase: { findUnique: vi.fn().mockResolvedValue(null), create: purchaseCreate },
      setting: { findUnique: vi.fn().mockResolvedValue(null) },
      round: { findMany: vi.fn().mockResolvedValue([]) },
      user: { findFirst: vi.fn().mockResolvedValue({ id: "cashier-1" }) },
      cashierRemittanceCharge: { findFirst: vi.fn().mockResolvedValue(null) },
      cashierCommission: { create: commissionCreate },
      auditEvent: { create: auditCreate },
      $queryRaw: vi.fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ decisionTime: new Date("2026-11-03T18:00:00.000Z") }]),
    };
    const prisma = { setting: { findUnique: vi.fn().mockResolvedValue(null) }, $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };

    await createNumericPurchase(prisma as never, {
      idempotencyKey: "cash-allocation-key-0001", cashierId: "cashier-1", paymentMethod: "CASH",
    });

    const data = purchaseCreate.mock.calls[0]![0].data;
    expect(data.totalCents).toBe(500);
    expect(data.numericIntent.create.roundCount).toBe(1);
    expect(data.numericIntent.create.numbers).toHaveLength(1);
    expect(data.numericIntent.create.numbers[0]).toMatch(/^\d{6}$/);
    expect(data).not.toHaveProperty("payment");
    expect(commissionCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      rateBasisPoints: 2000, amountCents: 100,
    }) });
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "NUMERIC_CASH_PURCHASE_CONFIRMED",
        metadata: expect.objectContaining({ allocationPending: true }),
      }),
    }));
  });
  it("blocks new cashier tickets while any consolidated remittance is pending", async () => {
    const chargeLookup = vi.fn().mockResolvedValue({ id: "charge-pending-1" });
    const purchaseCreate = vi.fn();
    const tx = {
      purchase: { findUnique: vi.fn().mockResolvedValue(null), create: purchaseCreate },
      setting: { findUnique: vi.fn().mockResolvedValue(null) },
      cashierRemittanceCharge: { findFirst: chargeLookup },
      $queryRaw: vi.fn().mockResolvedValue([]),
    };
    const prisma = { setting: { findUnique: vi.fn().mockResolvedValue(null) }, $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };

    await expect(createNumericPurchase(prisma as never, {
      idempotencyKey: "blocked-cashier-pix-0001", cashierId: "cashier-1", paymentMethod: "PIX",
    })).rejects.toMatchObject({ code: "CASHIER_FINANCIAL_BLOCKED" });

    expect(chargeLookup).toHaveBeenCalledWith({
      where: { cashierId: "cashier-1", status: "PENDING" },
      select: { id: true },
    });
    expect(purchaseCreate).not.toHaveBeenCalled();
  });

});
