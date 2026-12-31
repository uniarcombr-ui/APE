import { describe, expect, it } from "vitest";
import { calculatePrizeFees, calculatePrizeFeeBatch, PRIZE_FEE_THRESHOLD_CENTS } from "./prize-fees";

describe("calculatePrizeFees", () => {
  it("does not charge a single prize below R$ 1,000.00", () => {
    expect(calculatePrizeFees(PRIZE_FEE_THRESHOLD_CENTS - 1)).toMatchObject({
      administrativeFeeCents: 0, transactionFeeCents: 0, netCents: 99_999,
    });
  });

  it("charges 5% administrative and 5% bank transaction fees on a single prize from R$ 1,000.00", () => {
    expect(calculatePrizeFees(PRIZE_FEE_THRESHOLD_CENTS)).toMatchObject({
      grossCents: 100_000, administrativeFeeCents: 5_000,
      transactionFeeCents: 5_000, totalFeeCents: 10_000, netCents: 90_000,
    });
  });
});

describe("calculatePrizeFeeBatch", () => {
  it("applies the threshold independently to each winner's single prize", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 100_000 },
      { id: "winner-b", grossCents: 100_000 },
    ]);
    expect(result).toMatchObject({
      grossCents: 200_000, administrativeFeeCents: 10_000,
      transactionFeeCents: 10_000, totalFeeCents: 20_000, netCents: 180_000,
    });
    expect(result.allocations).toEqual([
      { id: "winner-a", grossCents: 100_000, administrativeFeeCents: 5_000, transactionFeeCents: 5_000, netCents: 90_000 },
      { id: "winner-b", grossCents: 100_000, administrativeFeeCents: 5_000, transactionFeeCents: 5_000, netCents: 90_000 },
    ]);
  });

  it("does not charge fees on two individual prizes below R$ 1,000.00 even when their sum exceeds the threshold", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 60_000 },
      { id: "winner-b", grossCents: 50_000 },
    ]);
    expect(result).toMatchObject({
      grossCents: 110_000, administrativeFeeCents: 0,
      transactionFeeCents: 0, totalFeeCents: 0, netCents: 110_000,
    });
  });

  it("charges only the individual prize that reaches the threshold", () => {
    const result = calculatePrizeFeeBatch([
      { id: "winner-a", grossCents: 100_000 },
      { id: "winner-b", grossCents: 50_000 },
      { id: "winner-c", grossCents: 99_999 },
    ]);
    expect(result.allocations.map(line => [line.id, line.administrativeFeeCents, line.transactionFeeCents, line.netCents])).toEqual([
      ["winner-a", 5_000, 5_000, 90_000],
      ["winner-b", 0, 0, 50_000],
      ["winner-c", 0, 0, 99_999],
    ]);
    expect(result).toMatchObject({ administrativeFeeCents: 5_000, transactionFeeCents: 5_000, netCents: 239_999 });
  });

  it("rejects empty, duplicate, and invalid batches", () => {
    expect(() => calculatePrizeFeeBatch([])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "same", grossCents: 1 }, { id: "same", grossCents: 2 }])).toThrow();
    expect(() => calculatePrizeFeeBatch([{ id: "bad", grossCents: 0 }])).toThrow();
  });
});
