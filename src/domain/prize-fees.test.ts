import { describe, expect, it } from "vitest";
import { calculatePrizeFees, calculatePrizeFeeBatch, resolvePrizeFeeSnapshot } from "./prize-fees";

describe("calculatePrizeFees", () => {
  it("applies both 5% fees to every prize, including amounts below R$1,000.00", () => {
    expect(calculatePrizeFees(1)).toMatchObject({
      grossCents: 1, administrativeFeeCents: 0,
      transactionFeeCents: 0, totalFeeCents: 0, netCents: 1,
    });
    expect(calculatePrizeFees(500)).toMatchObject({
      grossCents: 500, administrativeFeeCents: 25,
      transactionFeeCents: 25, totalFeeCents: 50, netCents: 450,
    });
    expect(calculatePrizeFees(99_999)).toMatchObject({
      grossCents: 99_999, administrativeFeeCents: 5_000,
      transactionFeeCents: 5_000, totalFeeCents: 10_000, netCents: 89_999,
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
      { id: "winner-a", grossCents: 500 },
      { id: "winner-b", grossCents: 1_500 },
    ]);
    expect(result).toMatchObject({
      grossCents: 2_000, administrativeFeeCents: 100,
      transactionFeeCents: 100, totalFeeCents: 200, netCents: 1_800,
    });
    expect(result.allocations).toEqual([
      { id: "winner-a", grossCents: 500, administrativeFeeCents: 25, transactionFeeCents: 25, netCents: 450 },
      { id: "winner-b", grossCents: 1_500, administrativeFeeCents: 75, transactionFeeCents: 75, netCents: 1_350 },
    ]);
  });

  it("calculates fees per winner rather than applying a threshold to the combined batch", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 600 },
      { id: "winner-b", grossCents: 500 },
    ]);
    expect(result).toMatchObject({
      grossCents: 1_100, administrativeFeeCents: 55,
      transactionFeeCents: 55, totalFeeCents: 110, netCents: 990,
    });
    expect(result.allocations.map(line => line.administrativeFeeCents + line.transactionFeeCents))
      .toEqual([60, 50]);
  });

  it("rejects empty, duplicate, and invalid batches", () => {
    expect(() => calculatePrizeFeeBatch([])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "same", grossCents: 1 }, { id: "same", grossCents: 2 }])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "bad", grossCents: 0 }])).toThrow();
  });
});


describe("resolvePrizeFeeSnapshot", () => {
  const legacy = {
    grossCents: 5_000,
    feeRuleVersion: "LEGACY_NO_FEE_V1",
    administrativeFeeCents: 0,
    transactionFeeCents: 0,
    netCents: 5_000,
  };

  it("preserves the no-fee snapshot for prizes already credited", () => {
    expect(resolvePrizeFeeSnapshot({ ...legacy, credited: true })).toEqual({
      administrativeFeeCents: 0,
      transactionFeeCents: 0,
      netCents: 5_000,
      feeRuleVersion: "LEGACY_NO_FEE_V1",
    });
  });

  it("applies the current fees to legacy prizes not yet credited", () => {
    expect(resolvePrizeFeeSnapshot({ ...legacy, credited: false })).toEqual({
      administrativeFeeCents: 250,
      transactionFeeCents: 250,
      netCents: 4_500,
      feeRuleVersion: "PRIZE_REDEMPTION_FEES_10_PERCENT_V1",
    });
  });

  it("keeps an existing current-rule snapshot unchanged", () => {
    const current = {
      grossCents: 5_000,
      feeRuleVersion: "PRIZE_REDEMPTION_FEES_10_PERCENT_V1",
      administrativeFeeCents: 250,
      transactionFeeCents: 250,
      netCents: 4_500,
    };
    expect(resolvePrizeFeeSnapshot({ ...current, credited: false })).toEqual({
      administrativeFeeCents: 250,
      transactionFeeCents: 250,
      netCents: 4_500,
      feeRuleVersion: "PRIZE_REDEMPTION_FEES_10_PERCENT_V1",
    });
  });
});
