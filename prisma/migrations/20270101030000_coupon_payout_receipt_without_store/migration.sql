-- Prize redemption receipts belong to the payout and winner, not a store.
ALTER TABLE "CouponPayoutReceipt" ALTER COLUMN "storeId" DROP NOT NULL;

ALTER TABLE "CouponPayoutReceipt" DROP CONSTRAINT "CouponPayoutReceipt_storeId_fkey";
ALTER TABLE "CouponPayoutReceipt"
ADD CONSTRAINT "CouponPayoutReceipt_storeId_fkey"
FOREIGN KEY ("storeId") REFERENCES "Store"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
