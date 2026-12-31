const CLAIM_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A prize is newly claimable only inside the publication window.
 * A request created inside that window remains eligible for recovery later;
 * provider state must still be checked before any retry is allowed.
 */
export function isNumericPrizeClaimWindowOpen(
  resultPublishedAt: Date | null,
  requestedAt: Date | null,
  now = new Date(),
): boolean {
  if (!resultPublishedAt) return false;
  const deadline = resultPublishedAt.getTime() + CLAIM_WINDOW_MS;
  return now.getTime() < deadline || Boolean(requestedAt && requestedAt.getTime() <= deadline);
}
