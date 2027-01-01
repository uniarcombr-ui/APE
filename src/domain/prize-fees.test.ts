import { describe, expect, it } from "vitest";
import { calculatePrizeFees, calculatePrizeFeeBatch, PRIZE_FEE_THRESHOLD_CENTS } from "./prize-fees";

describe("calculatePrizeFees", () => {
  it("charges both 5% fees on every positive prize amount", () => {
    expect(PRIZE_FEE_THRESHOLD_CENTS).toBe(1);
    expect(calculatePrizeFees(1)).toMatchObject({
      grossCents: 1, administrativeFeeCents: 0,
      transactionFeeCents: 0, totalFeeCents: 0, netCents: 1,
    });
    expect(calculatePrizeFees(500)).toMatchObject({
      grossCents: 500, administrativeFeeCents: 25,
      transactionFeeCents: 25, totalFeeCents: 50, netCents: 450,
    });
    expect(calculatePrizeFees(10_000)).toMatchObject({
      grossCents: 10_000, administrativeFeeCents: 500,
      transactionFeeCents: 500, totalFeeCents: 1_000, netCents: 9_000,
    });
    expect(calculatePrizeFees(100_000)).toMatchObject({
      grossCents: 100_000, administrativeFeeCents: 5_000,
      transactionFeeCents: 5_000, totalFeeCents: 10_000, netCents: 90_000,
    });
  });

  it("rejects invalid gross amounts", () => {
    expect(() => calculatePrizeFees(-1)).toThrow();
    expect(() => calculatePrizeFees(1.5)).toThrow();
  });
});

describe("calculatePrizeFeeBatch", () => {
  it("applies both fees independently to every winner's single prize", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 10_000 },
      { id: "winner-b", grossCents: 5_000 },
    ]);
    expect(result).toMatchObject({
      grossCents: 15_000, administrativeFeeCents: 750,
      transactionFeeCents: 750, totalFeeCents: 1_500, netCents: 13_500,
    });
    expect(result.allocations).toEqual([
      { id: "winner-a", grossCents: 10_000, administrativeFeeCents: 500, transactionFeeCents: 500, netCents: 9_000 },
      { id: "winner-b", grossCents: 5_000, administrativeFeeCents: 250, transactionFeeCents: 250, netCents: 4_500 },
    ]);
  });

  it("calculates each winner independently regardless of the combined batch value", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 60_000 },
      { id: "winner-b", grossCents: 50_000 },
    ]);
    expect(result).toMatchObject({
      grossCents: 110_000, administrativeFeeCents: 5_500,
      transactionFeeCents: 5_500, totalFeeCents: 11_000, netCents: 99_000,
    });
  });

  it("rejects empty, duplicate, and invalid batches", () => {
    expect(() => calculatePrizeFeeBatch([])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "same", grossCents: 1 }, { id: "same", grossCents: 2 }])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "bad", grossCents: 0 }])).toThrow();
  });
});
