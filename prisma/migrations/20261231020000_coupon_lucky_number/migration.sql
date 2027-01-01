-- Persist the lucky number assigned to each new Pix Prêmio title.
-- The queue starts empty, so there are no existing coupons to rank/backfill.
ALTER TABLE "Coupon"
  ADD COLUMN "numberInBatch" INTEGER NOT NULL;

CREATE UNIQUE INDEX "Coupon_batchId_numberInBatch_key"
ON "Coupon"("batchId", "numberInBatch");
