-- Coupon prize redemption is owned by the title/winner, not a store.
ALTER TABLE "CouponPayout" ALTER COLUMN "storeId" DROP NOT NULL;
