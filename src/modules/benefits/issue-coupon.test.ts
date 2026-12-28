import { describe, expect, it } from "vitest";
import { calculatePrizeAllocationCents, chooseDistinct } from "./issue-coupon";

describe("chooseDistinct coupon winners", () => {
  it("selects distinct coupons without replacement", () => {
    const members = Array.from({ length: 200 }, (_, index) => ({ id: String(index) }));
    const winners = chooseDistinct(members, 1);
    expect(winners).toHaveLength(1);
    expect(new Set(winners.map((winner) => winner.id)).size).toBe(1);
    expect(members.some((member) => member.id === winners[0].id)).toBe(true);
  });

  it("rejects winner counts outside the available group", () => {
    expect(() => chooseDistinct([{ id: "only" }], 2)).toThrow("COUPON_DRAW_WINNER_COUNT_INVALID");
    expect(() => chooseDistinct([{ id: "only" }], 0)).toThrow("COUPON_DRAW_WINNER_COUNT_INVALID");
  });
});

describe("calculatePrizeAllocationCents — Pix Prêmio", () => {
  it("applies the fixed 50/30/20 distribution to a 200-title group", () => {
    expect(calculatePrizeAllocationCents(100_000n, 1)).toEqual({
      totalGrossCents: 100_000n,
      totalCommissionCents: 20_000n,
      prizePoolCents: 50_000n,
      platformShareCents: 30_000n,
      bankReservedCents: 0n,
      prizePerWinnerCents: 50_000,
    });
  });

  it("rejects any winner count other than one and invalid totals", () => {
    expect(() => calculatePrizeAllocationCents(0n, 1)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(-1n, 1)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(100_000n, 0)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(100_000n, 2)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(1n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
  });
});
