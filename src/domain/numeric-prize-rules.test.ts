import { describe, expect, it } from "vitest";
import { APPROVED_NUMERIC_PRIZE_MULTIPLIERS, createNumericPrizeRuleSnapshot, NUMERIC_PRIZE_RULE_VERSION, readNumericPrizeMultipliers } from "./numeric-prize-rules";
describe("numeric prize rules", () => {
  it("defines five approved categories and multipliers", () => expect(APPROVED_NUMERIC_PRIZE_MULTIPLIERS).toEqual({ tens: 10, hundreds: 100, milhar: 1_000, quina: 10_000, sena: 100_000 }));
  it("creates and reads a versioned five-category snapshot", () => { const snapshot = createNumericPrizeRuleSnapshot(); expect(snapshot.version).toBe(NUMERIC_PRIZE_RULE_VERSION); expect(readNumericPrizeMultipliers(snapshot.version, snapshot)).toEqual(snapshot.multipliers); });
  it("rejects legacy, missing, mismatched, or malformed snapshots", () => { const valid = createNumericPrizeRuleSnapshot(); expect(readNumericPrizeMultipliers("numeric-six-digit-v2", { version: "numeric-six-digit-v2", multipliers: { ...valid.multipliers, unit: 6 } })).toBeNull(); expect(readNumericPrizeMultipliers("other", valid)).toBeNull(); expect(readNumericPrizeMultipliers(valid.version, null)).toBeNull(); expect(readNumericPrizeMultipliers(valid.version, { version: valid.version, multipliers: { ...valid.multipliers, sena: -1 } })).toBeNull(); });
});
