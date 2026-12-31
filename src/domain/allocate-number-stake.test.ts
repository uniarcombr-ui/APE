import { describe, expect, it } from "vitest";
import { allocateNumberStake } from "./allocate-number-stake";

describe("allocateNumberStake", () => {
  it("splits the R$5.00 minimum equally across five categories", () => {
    expect(allocateNumberStake(500)).toEqual({ tensCents: 100, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 });
  });
  it("assigns every remainder cent only to Dezena", () => {
    expect(allocateNumberStake(501)).toEqual({ tensCents: 101, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 });
    expect(allocateNumberStake(503)).toEqual({ tensCents: 103, hundredsCents: 100, milharCents: 100, quinaCents: 100, senaCents: 100 });
  });
  it("splits R$10.00 equally", () => {
    expect(allocateNumberStake(1_000)).toEqual({ tensCents: 200, hundredsCents: 200, milharCents: 200, quinaCents: 200, senaCents: 200 });
  });
  it("preserves every cent and sends the remainder to Dezena", () => {
    for (let totalCents = 500; totalCents <= 1_000; totalCents += 1) {
      const allocation = allocateNumberStake(totalCents), base = Math.floor(totalCents / 5);
      expect(Object.values(allocation).reduce((sum, value) => sum + value, 0)).toBe(totalCents);
      expect(allocation.tensCents).toBe(base + totalCents % 5);
      expect([allocation.hundredsCents, allocation.milharCents, allocation.quinaCents, allocation.senaCents]).toEqual([base, base, base, base]);
    }
  });
  it.each([0, 499, 500.5, Number.MAX_SAFE_INTEGER + 1])("rejects invalid total %s", value => expect(() => allocateNumberStake(value)).toThrow(/at least 500 cents/i));
});
