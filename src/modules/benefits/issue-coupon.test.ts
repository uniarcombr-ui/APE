import { describe, expect, it } from "vitest";
import { calculatePrizeAllocationCents, calculatePlatformFeeCents, chooseDistinct, resolveStoreCommissionRate } from "./issue-coupon";


describe("Pix Prêmio fixed economic rules", () => {
  it("requires a fixed R$5 title and a 20% cashier share", () => {
    expect(resolveStoreCommissionRate(500, 500)).toBe(2000);
    expect(() => resolveStoreCommissionRate(499, 2000)).toThrow("COUPON_PURCHASE_AMOUNT_INVALID");
    expect(() => resolveStoreCommissionRate(1000, 2000)).toThrow("COUPON_PURCHASE_AMOUNT_INVALID");
  });
  it("calculates the 50/30/20 split for a full group", () => {
    expect(calculatePlatformFeeCents(500, 2000)).toBe(150);
    expect(calculatePrizeAllocationCents(100_000n, 1)).toEqual({
      totalCommissionCents: 100_000n, prizePoolCents: 50_000n, platformShareCents: 30_000n,
      bankReservedCents: 20_000n, prizePerWinnerCents: 50_000,
    });
  });
  it("rejects configurable winner counts and non-fixed amounts", () => {
    expect(() => calculatePrizeAllocationCents(100_000n, 2)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(0n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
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

describe("calculatePrizeAllocationCents", () => {
  it("divides all commissions equally between the bank and drawn winners", () => {
    expect(calculatePrizeAllocationCents(20_000n, 1)).toEqual({
      totalCommissionCents: 20_000n, prizePoolCents: 20_000n, platformShareCents: 0n,
      bankReservedCents: 10_000n, prizePerWinnerCents: 10_000,
    });
    expect(calculatePrizeAllocationCents(20_000n, 2).prizePerWinnerCents).toBe(6_666);
    expect(calculatePrizeAllocationCents(20_000n, 2).bankReservedCents).toBe(6_668n);
    expect(calculatePrizeAllocationCents(20_000n, 3).prizePerWinnerCents).toBe(5_000);
  });
  it("assigns all integer-division remainder to the bank", () => {
    const a = calculatePrizeAllocationCents(20_008n, 2);
    expect(a.prizePoolCents).toBe(20_008n);
    expect(a.platformShareCents).toBe(0n);
    expect(a.prizePerWinnerCents).toBe(6_669);
    expect(a.bankReservedCents).toBe(6_670n);
    expect(a.bankReservedCents + 2n * BigInt(a.prizePerWinnerCents)).toBe(a.prizePoolCents);
  });
  it("rejects insufficient funds and invalid input", () => {
    expect(() => calculatePrizeAllocationCents(0n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents(1n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents(-1n, 1)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(100n, 0)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
  });
});
