-- Remove the retired Store domain. The APE database is initialized without imported
-- operational history; fail loudly if legacy store-only payout data is present.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Coupon" WHERE "status" IN ('STORE_CLAIMABLE', 'STORE_REDEEMED')) THEN
    RAISE EXCEPTION 'Legacy store coupon states must be reconciled before Store removal';
  END IF;
  IF EXISTS (SELECT 1 FROM "CouponPayout" WHERE "kind" = 'STORE_EXPIRED_CLAIM' OR "method" = 'GOODS') THEN
    RAISE EXCEPTION 'Legacy store payout records must be reconciled before Store removal';
  END IF;
END $$;

ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_storeId_fkey";
ALTER TABLE "CouponQueueState" DROP CONSTRAINT IF EXISTS "CouponQueueState_storeId_fkey";
ALTER TABLE "CouponBatch" DROP CONSTRAINT IF EXISTS "CouponBatch_storeId_fkey";
ALTER TABLE "Coupon" DROP CONSTRAINT IF EXISTS "Coupon_storeId_fkey";
ALTER TABLE "Coupon" DROP CONSTRAINT IF EXISTS "Coupon_storeClaimedById_fkey";
ALTER TABLE "CouponPayout" DROP CONSTRAINT IF EXISTS "CouponPayout_storeId_fkey";
ALTER TABLE "CouponPayoutReceipt" DROP CONSTRAINT IF EXISTS "CouponPayoutReceipt_storeId_fkey";

DROP TABLE IF EXISTS "StoreBillingCoupon";
DROP TABLE IF EXISTS "StoreBilling";
DROP TABLE IF EXISTS "StorePixKey";

ALTER TABLE "User" DROP COLUMN IF EXISTS "storeId";
ALTER TABLE "CouponQueueState" DROP COLUMN IF EXISTS "storeId";
ALTER TABLE "CouponBatch" DROP COLUMN IF EXISTS "storeId";
ALTER TABLE "Coupon" DROP COLUMN IF EXISTS "storeId";
ALTER TABLE "Coupon" DROP COLUMN IF EXISTS "storeClaimedAt";
ALTER TABLE "Coupon" DROP COLUMN IF EXISTS "storeClaimedById";
ALTER TABLE "CouponPayout" DROP COLUMN IF EXISTS "storeId";
ALTER TABLE "CouponPayoutReceipt" DROP COLUMN IF EXISTS "storeId";

DROP TABLE IF EXISTS "Store";
CREATE UNIQUE INDEX "CouponBatch_sequenceNumber_key" ON "CouponBatch"("sequenceNumber");

-- Rebuild enums to remove roles and payout states that existed only for Store.
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
CREATE TYPE "UserRole" AS ENUM ('PLAYER', 'CASHIER', 'ADMIN');
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole" USING ("role"::text::"UserRole");
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'PLAYER';
DROP TYPE "UserRole_old";

ALTER TYPE "CouponStatus" RENAME TO "CouponStatus_old";
CREATE TYPE "CouponStatus" AS ENUM ('ACTIVE', 'WINNER', 'REDEEMED', 'EXPIRED');
ALTER TABLE "Coupon" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Coupon" ALTER COLUMN "status" TYPE "CouponStatus" USING ("status"::text::"CouponStatus");
ALTER TABLE "Coupon" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
DROP TYPE "CouponStatus_old";

ALTER TYPE "CouponPayoutKind" RENAME TO "CouponPayoutKind_old";
CREATE TYPE "CouponPayoutKind" AS ENUM ('CUSTOMER_REDEMPTION');
ALTER TABLE "CouponPayout" ALTER COLUMN "kind" TYPE "CouponPayoutKind" USING ("kind"::text::"CouponPayoutKind");
DROP TYPE "CouponPayoutKind_old";

ALTER TYPE "CouponPayoutMethod" RENAME TO "CouponPayoutMethod_old";
CREATE TYPE "CouponPayoutMethod" AS ENUM ('PIX');
ALTER TABLE "CouponPayout" ALTER COLUMN "method" TYPE "CouponPayoutMethod" USING ("method"::text::"CouponPayoutMethod");
DROP TYPE "CouponPayoutMethod_old";

DROP TYPE IF EXISTS "StoreBillingStatus";
DROP TYPE IF EXISTS "CouponDrawMode";
