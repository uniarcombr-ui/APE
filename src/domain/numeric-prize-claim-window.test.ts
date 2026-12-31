import { describe, expect, it } from "vitest";
import { isNumericPrizeClaimWindowOpen } from "./numeric-prize-claim-window";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("isNumericPrizeClaimWindowOpen", () => {
  const publishedAt = new Date("2026-12-01T12:00:00.000Z");
  const deadline = new Date(publishedAt.getTime() + 7 * DAY_MS);

  it("allows a new request before the seven-day deadline", () => {
    expect(isNumericPrizeClaimWindowOpen(publishedAt, null, new Date(deadline.getTime() - 1))).toBe(true);
  });

  it("rejects a new request at or after the seven-day deadline", () => {
    expect(isNumericPrizeClaimWindowOpen(publishedAt, null, deadline)).toBe(false);
    expect(isNumericPrizeClaimWindowOpen(publishedAt, null, new Date(deadline.getTime() + 1))).toBe(false);
  });

  it("keeps a request created within the deadline eligible for recovery afterward", () => {
    const requestedAt = new Date(deadline.getTime() - 1);
    expect(isNumericPrizeClaimWindowOpen(publishedAt, requestedAt, new Date(deadline.getTime() + DAY_MS))).toBe(true);
  });

  it("does not preserve a request that was created after the deadline", () => {
    const requestedAt = new Date(deadline.getTime() + 1);
    expect(isNumericPrizeClaimWindowOpen(publishedAt, requestedAt, new Date(deadline.getTime() + 2 * DAY_MS))).toBe(false);
  });

  it("rejects records without a published result", () => {
    expect(isNumericPrizeClaimWindowOpen(null, new Date(), new Date())).toBe(false);
  });
});
