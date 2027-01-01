-- Coupon prize redemption is owned by the title/winner, not a store.
ALTER TABLE "CouponPayout" ALTER COLUMN "storeId" DROP NOT NULL;

ALTER TABLE "CouponPayout" DROP CONSTRAINT "CouponPayout_storeId_fkey";
ALTER TABLE "CouponPayout"
ADD CONSTRAINT "CouponPayout_storeId_fkey"
FOREIGN KEY ("storeId") REFERENCES "Store"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
