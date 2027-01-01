import { describe, expect, it } from "vitest";
import { calculatePrizeFees, calculatePrizeFeeBatch, PRIZE_FEE_THRESHOLD_CENTS } from "./prize-fees";

describe("calculatePrizeFees", () => {
  it("starts both 5% fees at R$1,000.00, inclusive", () => {
    expect(PRIZE_FEE_THRESHOLD_CENTS).toBe(100_000);
    expect(calculatePrizeFees(99_999)).toMatchObject({
      grossCents: 99_999, administrativeFeeCents: 0,
      transactionFeeCents: 0, totalFeeCents: 0, netCents: 99_999,
    });
    expect(calculatePrizeFees(100_000)).toMatchObject({
      grossCents: 100_000, administrativeFeeCents: 5_000,
      transactionFeeCents: 5_000, totalFeeCents: 10_000, netCents: 90_000,
    });
    expect(calculatePrizeFees(100_100)).toMatchObject({
      grossCents: 100_100, administrativeFeeCents: 5_005,
      transactionFeeCents: 5_005, totalFeeCents: 10_010, netCents: 90_090,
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
      { id: "winner-a", grossCents: 100_000 },
      { id: "winner-b", grossCents: 150_000 },
    ]);
    expect(result).toMatchObject({
      grossCents: 250_000, administrativeFeeCents: 12_500,
      transactionFeeCents: 12_500, totalFeeCents: 25_000, netCents: 225_000,
    });
    expect(result.allocations).toEqual([
      { id: "winner-a", grossCents: 100_000, administrativeFeeCents: 5_000, transactionFeeCents: 5_000, netCents: 90_000 },
      { id: "winner-b", grossCents: 150_000, administrativeFeeCents: 7_500, transactionFeeCents: 7_500, netCents: 135_000 },
    ]);
  });

  it("calculates each winner independently regardless of the combined batch value", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 60_000 },
      { id: "winner-b", grossCents: 50_000 },
    ]);
    expect(result).toMatchObject({
      grossCents: 110_000, administrativeFeeCents: 0,
      transactionFeeCents: 0, totalFeeCents: 0, netCents: 110_000,
    });
  });

  it("rejects empty, duplicate, and invalid batches", () => {
    expect(() => calculatePrizeFeeBatch([])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "same", grossCents: 1 }, { id: "same", grossCents: 2 }])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "bad", grossCents: 0 }])).toThrow();
  });
});
