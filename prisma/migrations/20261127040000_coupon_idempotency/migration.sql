-- The APE database is initialized empty. Every Coupon is created by the
-- current application and must receive its real idempotency key at creation.
ALTER TABLE "Coupon"
  ADD COLUMN "idempotencyKey" TEXT NOT NULL;

CREATE UNIQUE INDEX "Coupon_idempotencyKey_key"
  ON "Coupon"("idempotencyKey");
