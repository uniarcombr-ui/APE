import { describe, expect, it, vi } from "vitest";
import { confirmPixPayment } from "./confirm-payment";
const issueCoupon = vi.hoisted(() => vi.fn());
vi.mock("@/modules/benefits/issue-coupon", () => ({
  issueCouponInTransaction: issueCoupon,
}));


const now = new Date("2026-10-30T15:35:00.123Z");
const oldRound = {
  id: "round-old",
  code: "JN-20261030-1230",
  startsAt: new Date("2026-10-30T15:01:00.000Z"),
  cutoffAt: new Date("2026-10-30T15:29:00.000Z"),
  resultAt: new Date("2026-10-30T15:30:00.000Z"),
  status: "CLOSED",
};
const nextRound = {
  id: "round-next",
  code: "JN-20261030-1300",
  startsAt: new Date("2026-10-30T15:31:00.000Z"),
  cutoffAt: new Date("2026-10-30T15:59:00.000Z"),
  resultAt: new Date("2026-10-30T16:00:00.000Z"),
  status: "SCHEDULED",
};

function setup(availableRounds = [nextRound]) {
  const paymentUpdate = vi.fn().mockResolvedValue({});
  const participationUpdate = vi.fn().mockResolvedValue({});
  const participationUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const purchaseUpdate = vi.fn().mockResolvedValue({});
  const auditCreate = vi.fn().mockResolvedValue({});
  const auditFindFirst = vi.fn().mockResolvedValue(null);
  const roundFindMany = vi.fn()
    .mockResolvedValueOnce([oldRound])
    .mockResolvedValueOnce(availableRounds);
  const tx = {
    payment: { findUnique: vi.fn().mockResolvedValue({
      id: "payment-1",
      purchaseId: "purchase-1",
      status: "PENDING",
      amountCents: 200,
      purchase: { status: "PENDING_PAYMENT", totalCents: 200, receiptCode: null, cashierId: null },
    }), update: paymentUpdate },
    purchaseParticipation: {
      findMany: vi.fn().mockResolvedValue([
        { id: "participation-1", roundId: "round-old", totalCents: 200 },
      ]),
      update: participationUpdate,
      updateMany: participationUpdateMany,
    },
    round: { findMany: roundFindMany },
    purchase: { update: purchaseUpdate },
    auditEvent: { create: auditCreate, findFirst: auditFindFirst },
    $queryRaw: vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "round-old" }, { id: "round-next" }])
      .mockResolvedValueOnce([{ decisionTime: now }]),
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
  };
  return { prisma, tx, paymentUpdate, participationUpdate, participationUpdateMany, purchaseUpdate, auditCreate, auditFindFirst };
}

describe("confirmPixPayment next-valid-round allocation", () => {
  it("moves a late-paid purchase to the next valid round and records both schedules", async () => {
    const mocks = setup();
    const result = await confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-1",
      providerStatus: "processed",
      providerStatusDetail: "accredited",
    });

    expect(result).toMatchObject({ outcome: "confirmed", receiptCode: expect.stringMatching(/^SQ-[A-F0-9]{16}$/) });
    expect(mocks.tx.$queryRaw.mock.calls[1]![0].join(" ")).toContain("LIMIT");
    expect(mocks.tx.$queryRaw.mock.calls[1]![0].join(" ")).toContain("FOR UPDATE");
    expect(mocks.participationUpdate).toHaveBeenCalledWith({
      where: { id: "participation-1" },
      data: { roundId: "round-next", totalCents: 200 },
    });
    expect(mocks.participationUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { purchaseId: "purchase-1", status: "PENDING" },
      data: expect.objectContaining({ status: "CONFIRMED", confirmedAt: now }),
    }));
    expect(mocks.purchaseUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "purchase-1" },
      data: expect.objectContaining({ status: "CONFIRMED", confirmedAt: now }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "PIX_PAYMENT_CONFIRMED",
        metadata: expect.objectContaining({
          decisionTime: now.toISOString(),
          originalRounds: [expect.objectContaining({ code: oldRound.code, cutoffAt: oldRound.cutoffAt.toISOString() })],
          assignedRounds: [expect.objectContaining({ code: nextRound.code, cutoffAt: nextRound.cutoffAt.toISOString() })],
        }),
      }),
    }));
  });

  it("does not issue a receipt or participation when no valid round is available", async () => {
    const mocks = setup([]);
    const result = await confirmPixPayment(mocks.prisma as never, {
      paymentId: "payment-1",
      providerStatus: "processed",
      providerStatusDetail: "accredited",
    });

    expect(result).toMatchObject({ outcome: "late_or_unavailable", reason: "NO_NEXT_VALID_ROUND" });
    expect(mocks.participationUpdate).not.toHaveBeenCalled();
    expect(mocks.participationUpdateMany).not.toHaveBeenCalled();
    expect(mocks.purchaseUpdate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "payment-1" },
      data: expect.objectContaining({ providerStatus: "processed" }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS" }),
    }));
  });

  it("creates final round participations from the stored intent only after Pix approval", async () => {
    const createParticipation = vi.fn().mockResolvedValue({ id: "participation-final-1" });
    const createNumericLines = vi.fn().mockResolvedValue({ count: 1 });
    const paymentUpdate = vi.fn().mockResolvedValue({});
    const purchaseUpdate = vi.fn().mockResolvedValue({});
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      payment: { findUnique: vi.fn().mockResolvedValue({
        id: "payment-1", purchaseId: "purchase-1", status: "PENDING", amountCents: 500,
        purchase: {
          status: "PENDING_PAYMENT", totalCents: 500, receiptCode: null, cashierId: null,
          numericIntent: {
            roundCount: 1, numbers: ["000007"],
            allocation: { tensCents: 100, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 },
            ruleVersion: "numeric-v1", ruleSnapshot: { version: "numeric-v1" },
          },
        },
      }), update: paymentUpdate },
      purchaseParticipation: {
        findMany: vi.fn().mockResolvedValue([]),
        create: createParticipation,
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      numericParticipationLine: { createMany: createNumericLines },
      round: { findMany: vi.fn().mockResolvedValue([nextRound]) },
      purchase: { update: purchaseUpdate },
      auditEvent: { create: auditCreate, findFirst: vi.fn().mockResolvedValue(null) },
      $queryRaw: vi.fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: "round-next" }])
        .mockResolvedValueOnce([{ decisionTime: now }]),
    };
    const prisma = { $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };

    const result = await confirmPixPayment(prisma as never, {
      paymentId: "payment-1", providerStatus: "processed", providerStatusDetail: "accredited",
    });

    expect(result).toMatchObject({ outcome: "confirmed", receiptCode: expect.stringMatching(/^SQ-[A-F0-9]{16}$/) });
    expect(createParticipation).toHaveBeenCalledWith(expect.objectContaining({
      data: { purchaseId: "purchase-1", roundId: "round-next", status: "PENDING", totalCents: 500 },
      select: { id: true },
    }));
    expect(createNumericLines).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        participationId: "participation-final-1", numberValue: "000007",
        tensCents: 100, senaCents: 100, ruleVersion: "numeric-v1",
      })],
    });
    expect(purchaseUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "CONFIRMED", confirmedAt: now }),
    }));
  });

});


describe("confirmPixPayment Pix Prêmio", () => {
  it("issues the title and seller commission atomically only after Mercado Pago confirmation", async () => {
    const coupon = { id: "coupon-1", publicCode: "public-code-1" };
    const batch = { id: "batch-1", sequenceNumber: 7 };
    issueCoupon.mockResolvedValue({ coupon, batch, replayed: false });
    const paymentUpdate = vi.fn().mockResolvedValue({});
    const purchaseUpdate = vi.fn().mockResolvedValue({});
    const commissionCreate = vi.fn().mockResolvedValue({});
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      payment: {
        findUnique: vi.fn().mockResolvedValue({
          id: "payment-1", purchaseId: "purchase-1", status: "PENDING",
          amountCents: 500, provider: "MERCADO_PAGO",
          purchase: {
            status: "PENDING_PAYMENT", productCode: "PIX_PREMIO", paymentMethod: "PIX",
            totalCents: 500, receiptCode: null, cashierId: "cashier-1", playerId: null,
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

    const result = await confirmPixPayment(prisma as never, {
      paymentId: "payment-1", providerStatus: "processed", providerStatusDetail: "accredited",
    });

    expect(issueCoupon).toHaveBeenCalledWith(tx, {
      issuedById: "cashier-1",
      idempotencyKey: "pix-premio-payment-purchase-1",
      purchaseAmountCents: 500,
      purchaseId: "purchase-1",
    });
    expect(paymentUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "payment-1" }, data: expect.objectContaining({ status: "CONFIRMED" }),
    }));
    expect(purchaseUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "purchase-1" }, data: expect.objectContaining({ status: "CONFIRMED", receiptCode: "public-code-1" }),
    }));
    expect(commissionCreate).toHaveBeenCalledWith({ data: {
      purchaseId: "purchase-1", cashierId: "cashier-1", rateBasisPoints: 2000, amountCents: 100,
    } });
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "PIX_PREMIO_PAYMENT_CONFIRMED", entityId: "purchase-1" }),
    }));
    expect(result).toEqual({ outcome: "confirmed", receiptCode: "public-code-1" });
  });
});
