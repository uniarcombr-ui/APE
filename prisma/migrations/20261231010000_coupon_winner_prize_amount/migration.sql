ALTER TABLE "Coupon" ADD COLUMN "prizeAmountCents" INTEGER;

-- No historical winners exist in the clean-start database. New winners receive
-- their exact per-winner amount when their batch is drawn.
