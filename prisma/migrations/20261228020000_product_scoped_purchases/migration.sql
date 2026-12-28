ALTER TABLE "Purchase"
  ADD COLUMN "productCode" TEXT NOT NULL DEFAULT 'SUPER_SENA';

ALTER TABLE "Coupon"
  ADD COLUMN "purchaseId" TEXT,
  ADD COLUMN "prizeContributionCents" INTEGER;

CREATE UNIQUE INDEX "Coupon_purchaseId_key" ON "Coupon"("purchaseId");

ALTER TABLE "Coupon"
  ADD CONSTRAINT "Coupon_purchaseId_fkey"
  FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Purchase_productCode_status_createdAt_idx"
  ON "Purchase"("productCode", "status", "createdAt");
