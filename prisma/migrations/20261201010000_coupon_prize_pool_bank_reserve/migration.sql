ALTER TABLE "CouponBatch"
  ADD COLUMN "totalCommissionCents" BIGINT,
  ADD COLUMN "prizePoolCents" BIGINT,
  ADD COLUMN "platformShareCents" BIGINT,
  ADD COLUMN "bankReservedCents" BIGINT,
  ADD COLUMN "prizePerWinnerCents" INTEGER,
  ADD COLUMN "prizeRuleVersion" INTEGER;

-- No drawn batches exist in the clean-start database; new draws calculate
-- and persist the prize allocation under the current rule version.
ALTER TABLE "CouponBatch"
  DROP COLUMN "averagePurchaseAmountCents",
  DROP COLUMN "totalPurchaseAmountCents";

ALTER TABLE "CouponBatch"
  ADD CONSTRAINT "CouponBatch_prizePerWinnerCents_check"
    CHECK ("prizePerWinnerCents" IS NULL OR "prizePerWinnerCents" > 0),
  ADD CONSTRAINT "CouponBatch_prizeRuleVersion_check"
    CHECK ("prizeRuleVersion" IS NULL OR "prizeRuleVersion" >= 0);
