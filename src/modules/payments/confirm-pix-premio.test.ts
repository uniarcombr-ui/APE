import { describe, expect, it, vi } from "vitest";

const couponMocks = vi.hoisted(() => ({
  issueCouponInTransaction: vi.fn(),
}));

vi.mock("@/modules/benefits/issue-coupon", () => couponMocks);

import { confirmPixPayment } from "./confirm-payment";

function setup(overrides: { payment?: Record<string, unknown>; issued?: unknown } = {}) {
  const paymentUpdate = vi.fn().mockResolvedValue({});
  const purchaseUpdate = vi.fn().mockResolvedValue({});
  const auditCreate = vi.fn().mockResolvedValue({});
  const commissionCreate = vi.fn().mockResolvedValue({});
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    payment: {
      findUnique: vi.fn().mockResolvedValue(overrides.payment ?? {
        id: "payment-pix-premio",
        purchaseId: "purchase-pix-premio",
        status: "PENDING",
        amountCents: 500,
        provider: "MERCADO_PAGO",
        purchase: {
          status: "PENDING_PAYMENT",
          productCode: "PIX_PREMIO",
          paymentMethod: "PIX",
          totalCents: 500,
          receiptCode: null,
          cashierId: "cashier-1",
          playerId: null,
          numericIntent: null,
        },
      }),
      update: paymentUpdate,
    },
    purchase: { update: purchaseUpdate },
    cashierCommission: { create: commissionCreate },
    auditEvent: { create: auditCreate },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
  };
  if (overrides.issued !== undefined) {
    couponMocks.issueCouponInTransaction.mockResolvedValue(overrides.issued);
  }
  return { prisma, tx, paymentUpdate, purchaseUpdate, auditCreate, commissionCreate };
}

describe("confirmPixPayment — Pix Prêmio", () => {
  it("emits one title and confirms payment and purchase in the same transaction", async () => {
    couponMocks.issueCouponInTransaction.mockReset().mockResolvedValue({
      coupon: { id: "coupon-1", publicCode: "PUBLIC-CODE-1" },
      batch: { id: "batch-1", sequenceNumber: 8, status: "OPEN" },
      replayed: false,
    });
    const mocks = setup();

    const result = await confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-pix-premio",
      providerStatus: "approved",
      providerStatusDetail: "accredited",
    });

    expect(result).toEqual({ outcome: "confirmed", receiptCode: "PUBLIC-CODE-1" });
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(couponMocks.issueCouponInTransaction).toHaveBeenCalledTimes(1);
    expect(couponMocks.issueCouponInTransaction).toHaveBeenCalledWith(mocks.tx, {
      issuedById: "cashier-1",
      idempotencyKey: "pix-premio-payment-purchase-pix-premio",
      purchaseAmountCents: 500,
      purchaseId: "purchase-pix-premio",
    });
    expect(mocks.paymentUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "payment-pix-premio" },
      data: expect.objectContaining({ status: "CONFIRMED", providerStatus: "approved" }),
    }));
    expect(mocks.purchaseUpdate).toHaveBeenCalledWith({
      where: { id: "purchase-pix-premio" },
      data: expect.objectContaining({ status: "CONFIRMED", receiptCode: "PUBLIC-CODE-1" }),
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "PIX_PREMIO_PAYMENT_CONFIRMED",
        metadata: expect.objectContaining({ couponId: "coupon-1", publicCode: "PUBLIC-CODE-1" }),
      }),
    }));
    expect(mocks.commissionCreate).toHaveBeenCalledWith({
      data: {
        purchaseId: "purchase-pix-premio",
        cashierId: "cashier-1",
        rateBasisPoints: 2000,
        amountCents: 100,
      },
    });
  });

  it("issues direct player purchases into the same global queue without a seller commission", async () => {
    couponMocks.issueCouponInTransaction.mockReset().mockResolvedValue({
      coupon: { id: "coupon-player", publicCode: "PLAYER-CODE", storeId: null, issuedById: null },
      batch: { id: "global-batch", sequenceNumber: 9, status: "OPEN" },
      replayed: false,
    });
    const mocks = setup({
      payment: {
        id: "payment-player", purchaseId: "purchase-player", status: "PENDING", amountCents: 500,
        provider: "MERCADO_PAGO",
        purchase: {
          status: "PENDING_PAYMENT", productCode: "PIX_PREMIO", paymentMethod: "PIX",
          totalCents: 500, receiptCode: null, cashierId: null, playerId: "player-1", numericIntent: null,
        },
      },
    });
    const result = await confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-player", providerStatus: "approved", providerStatusDetail: "accredited",
    });
    expect(result).toEqual({ outcome: "confirmed", receiptCode: "PLAYER-CODE" });
    expect(couponMocks.issueCouponInTransaction).toHaveBeenCalledWith(mocks.tx, {
      issuedById: null,
      idempotencyKey: "pix-premio-payment-purchase-player",
      purchaseAmountCents: 500,
      purchaseId: "purchase-player",
    });
    expect(mocks.commissionCreate).not.toHaveBeenCalled();
  });

  it("returns the existing receipt without issuing a second title on duplicate confirmation", async () => {
    couponMocks.issueCouponInTransaction.mockReset();
    const mocks = setup({
      payment: {
        id: "payment-pix-premio",
        purchaseId: "purchase-pix-premio",
        status: "CONFIRMED",
        amountCents: 500,
        provider: "MERCADO_PAGO",
        purchase: {
          status: "CONFIRMED",
          productCode: "PIX_PREMIO",
          totalCents: 500,
          receiptCode: "PUBLIC-CODE-1",
          cashierId: "cashier-1",
          playerId: null,
          numericIntent: null,
        },
      },
    });

    const result = await confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-pix-premio",
      providerStatus: "approved",
      providerStatusDetail: "accredited",
    });

    expect(result).toEqual({ outcome: "already_confirmed", receiptCode: "PUBLIC-CODE-1" });
    expect(couponMocks.issueCouponInTransaction).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(mocks.purchaseUpdate).not.toHaveBeenCalled();
  });

  it("propagates title issuance failure so the enclosing transaction rolls back", async () => {
    couponMocks.issueCouponInTransaction.mockReset().mockRejectedValue(new Error("COUPON_STORE_BILLING_LIMIT_REACHED"));
    const mocks = setup();

    await expect(confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-pix-premio",
      providerStatus: "approved",
      providerStatusDetail: "accredited",
    })).rejects.toThrow("COUPON_STORE_BILLING_LIMIT_REACHED");

    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(mocks.purchaseUpdate).not.toHaveBeenCalled();
    expect(mocks.commissionCreate).not.toHaveBeenCalled();
  });

  it("rejects a Pix Prêmio purchase whose amount or cashier is invalid", async () => {
    couponMocks.issueCouponInTransaction.mockReset();
    const mocks = setup({
      payment: {
        id: "payment-pix-premio",
        purchaseId: "purchase-pix-premio",
        status: "PENDING",
        amountCents: 600,
        provider: "MERCADO_PAGO",
        purchase: {
          status: "PENDING_PAYMENT",
          productCode: "PIX_PREMIO",
          totalCents: 600,
          receiptCode: null,
          cashierId: "cashier-1",
          playerId: null,
          numericIntent: null,
        },
      },
    });

    await expect(confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-pix-premio",
      providerStatus: "approved",
      providerStatusDetail: "accredited",
    })).rejects.toThrow("Pix Premio payment does not match an eligible player or seller purchase");
    expect(couponMocks.issueCouponInTransaction).not.toHaveBeenCalled();
  });
});
