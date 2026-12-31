ALTER TABLE "Coupon" ADD COLUMN "prizeAmountCents" INTEGER;

-- Preserve the already-recorded per-winner amount for historical winners.
UPDATE "Coupon" AS coupon
SET "prizeAmountCents" = batch."prizePerWinnerCents"
FROM "CouponBatch" AS batch
WHERE coupon."batchId" = batch."id"
  AND coupon."status" = 'WINNER'
  AND batch."prizePerWinnerCents" IS NOT NULL;
