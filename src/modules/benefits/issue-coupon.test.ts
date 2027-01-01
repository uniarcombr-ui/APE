import { describe, expect, it } from "vitest";
import { calculatePrizeAllocationCents, calculatePlatformFeeCents, chooseDistinct, resolveStoreCommissionRate } from "./issue-coupon";


describe("Pix Prêmio configurable title price and fixed economic split", () => {
  it("accepts configurable positive title prices and keeps a 20% cashier share", () => {
    expect(resolveStoreCommissionRate(500, 500)).toBe(2000);
    expect(resolveStoreCommissionRate(499, 2000)).toBe(2000);
    expect(resolveStoreCommissionRate(1000, 2000)).toBe(2000);
    expect(() => resolveStoreCommissionRate(99, 2000)).toThrow("COUPON_PURCHASE_AMOUNT_INVALID");
  });
  it("calculates the 50/30/20 split for a full group", () => {
    expect(calculatePlatformFeeCents(500, 2000)).toBe(150);
    expect(calculatePrizeAllocationCents([{ purchaseAmountCents: 100_000, platformFeeCents: 30_000 }], 1)).toEqual({
      totalCommissionCents: 100_000n, prizePoolCents: 50_000n, platformShareCents: 30_000n,
      bankReservedCents: 20_000n, prizePerWinnerCents: 50_000, remainderCents: 0,
    });
  });
  it("allocates direct player and seller titles in the same group with channel-specific platform shares", () => {
    expect(calculatePrizeAllocationCents([
      { purchaseAmountCents: 500, platformFeeCents: 250 },
      { purchaseAmountCents: 500, platformFeeCents: 150 },
    ], 1)).toMatchObject({
      totalCommissionCents: 1000n,
      prizePoolCents: 500n,
      platformShareCents: 400n,
      bankReservedCents: 100n,
      prizePerWinnerCents: 500,
    });
  });
  it("divides the same 50% prize pool equally among configured winners", () => {
    expect(calculatePrizeAllocationCents([{ purchaseAmountCents: 100_000, platformFeeCents: 30_000 }], 2)).toMatchObject({
      prizePoolCents: 50_000n, prizePerWinnerCents: 25_000, remainderCents: 0,
    });
    expect(calculatePrizeAllocationCents([{ purchaseAmountCents: 100_002, platformFeeCents: 30_000 }], 2)).toMatchObject({
      prizePoolCents: 50_001n, prizePerWinnerCents: 25_000, remainderCents: 1,
    });
    expect(calculatePrizeAllocationCents([{ purchaseAmountCents: 100_000, platformFeeCents: 30_000 }], 1)).toMatchObject({
      prizePoolCents: 50_000n, prizePerWinnerCents: 50_000, remainderCents: 0,
    });
  });
  it("rejects invalid winner counts and insufficient prize pools", () => {
    expect(() => calculatePrizeAllocationCents([{ purchaseAmountCents: 100_000, platformFeeCents: 30_000 }], 0)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents([{ purchaseAmountCents: 100_000, platformFeeCents: 30_000 }], 100_001)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents([{ purchaseAmountCents: 500, platformFeeCents: 150 }], 251)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
  });
});

describe("chooseDistinct coupon winners", () => {
  it("selects the requested number of distinct coupons without replacement", () => {
    const members = Array.from({ length: 100 }, (_, index) => ({ id: String(index) }));
    const winners = chooseDistinct(members, 3);
    expect(winners).toHaveLength(3);
    expect(new Set(winners.map((winner) => winner.id)).size).toBe(3);
    expect(winners.every((winner) => members.some((member) => member.id === winner.id))).toBe(true);
  });

  it("rejects winner counts outside the batch size", () => {
    expect(() => chooseDistinct([{ id: "only" }], 2)).toThrow("COUPON_DRAW_WINNER_COUNT_INVALID");
    expect(() => chooseDistinct([{ id: "only" }], 0)).toThrow("COUPON_DRAW_WINNER_COUNT_INVALID");
  });
});

