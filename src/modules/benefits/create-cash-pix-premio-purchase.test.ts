import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCashPixPremioPurchase } from "./create-cash-pix-premio-purchase";

const issueCoupon = vi.hoisted(() => vi.fn());

vi.mock("@/modules/benefits/issue-coupon", () => ({
  issueCouponInTransaction: issueCoupon,
}));

function fixture() {
  const coupon = {
    id: "coupon-1", publicCode: "public-code-1", storeId: "store-1",
    issuedById: "cashier-1", purchaseAmountCents: 500, status: "ACTIVE",
    issuedAt: new Date("2026-12-31T18:00:00.000Z"), customerRedemptionDeadline: null,
    batchId: "batch-1",
  };
  const batch = { id: "batch-1", sequenceNumber: 1, status: "OPEN", completedAt: null, prizePerWinnerCents: null };
  const purchase = {
    id: "purchase-1", cashierId: "cashier-1", status: "CONFIRMED", productCode: "PIX_PREMIO",
    paymentMethod: "CASH", totalCents: 500, receiptCode: "public-code-1",
  };
  const tx = {
    $queryRaw: vi.fn(),
    user: { findUnique: vi.fn().mockResolvedValue({ id: "cashier-1", role: "CASHIER", status: "ACTIVE", storeId: "store-1" }) },
    purchase: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ ...purchase, receiptCode: null }),
      update: vi.fn().mockResolvedValue(purchase),
    },
    cashierRemittanceCharge: { findFirst: vi.fn().mockResolvedValue(null) },
    coupon: { findUnique: vi.fn().mockResolvedValue(coupon) },
    couponBatch: { findUnique: vi.fn().mockResolvedValue(batch) },
    cashierCommission: { create: vi.fn().mockResolvedValue({}) },
    auditEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: unknown) => unknown) => callback(tx)),
  };
  return { tx, prisma, coupon, batch, purchase };
}

describe("createCashPixPremioPurchase", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a canonical confirmed CASH purchase, coupon and cashier commission atomically", async () => {
    const { tx, prisma, coupon, batch, purchase } = fixture();
    issueCoupon.mockResolvedValue({ coupon, batch, replayed: false });

    const result = await createCashPixPremioPurchase(prisma as never, {
      cashierId: "cashier-1", idempotencyKey: "cash-pix-premio-0001", purchaseAmountCents: 500,
    });

    expect(tx.purchase.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      cashierId: "cashier-1", status: "CONFIRMED", productCode: "PIX_PREMIO",
      paymentMethod: "CASH", totalCents: 500, idempotencyKey: "cash-pix-premio-0001",
    }) });
    expect(issueCoupon).toHaveBeenCalledWith(expect.anything(), {
      issuedById: "cashier-1", idempotencyKey: "cash-pix-premio-0001", purchaseAmountCents: 500,
      purchaseId: "purchase-1",
    });
    expect(tx.cashierCommission.create).toHaveBeenCalledWith({ data: {
      purchaseId: "purchase-1", cashierId: "cashier-1", rateBasisPoints: 2000, amountCents: 100,
    } });
    expect(result).toMatchObject({ purchase, coupon, batch, replayed: false });
  });

  it("returns the existing canonical purchase on an idempotent replay", async () => {
    const { tx, prisma, coupon, batch, purchase } = fixture();
    tx.purchase.findUnique.mockResolvedValue(purchase);
    const result = await createCashPixPremioPurchase(prisma as never, {
      cashierId: "cashier-1", idempotencyKey: "cash-pix-premio-0001", purchaseAmountCents: 500,
    });
    expect(result).toMatchObject({ purchase, coupon, batch, replayed: true });
    expect(tx.purchase.create).not.toHaveBeenCalled();
    expect(issueCoupon).not.toHaveBeenCalled();
    expect(tx.cashierCommission.create).not.toHaveBeenCalled();
  });

  it("rejects cash title prices below the R$ 5.00 minimum before opening a transaction", async () => {
    const { prisma } = fixture();
    await expect(createCashPixPremioPurchase(prisma as never, {
      cashierId: "cashier-1", idempotencyKey: "cash-pix-premio-0001", purchaseAmountCents: 499,
    })).rejects.toThrow("PIX_PREMIO_CASH_PURCHASE_INPUT_INVALID");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("blocks the cashier when a consolidated remittance is pending", async () => {
    const { tx, prisma } = fixture();
    tx.cashierRemittanceCharge.findFirst.mockResolvedValue({ id: "charge-1" });
    await expect(createCashPixPremioPurchase(prisma as never, {
      cashierId: "cashier-1", idempotencyKey: "cash-pix-premio-0001", purchaseAmountCents: 500,
    })).rejects.toThrow("CASHIER_FINANCIAL_BLOCKED");
    expect(tx.purchase.create).not.toHaveBeenCalled();
    expect(issueCoupon).not.toHaveBeenCalled();
  });
});
