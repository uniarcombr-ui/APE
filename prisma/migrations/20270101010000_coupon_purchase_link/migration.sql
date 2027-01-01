-- Link a Pix Prêmio title to the canonical purchase that paid for it.
-- Nullable to preserve historical seller-issued titles and existing records.
ALTER TABLE "Coupon" ADD COLUMN "purchaseId" TEXT;

CREATE UNIQUE INDEX "Coupon_purchaseId_key" ON "Coupon"("purchaseId");

ALTER TABLE "Coupon"
ADD CONSTRAINT "Coupon_purchaseId_fkey"
FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
