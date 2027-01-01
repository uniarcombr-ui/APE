-- Persist the immutable gross/fee/net breakdown for each Pix Prêmio redemption.
-- Existing transfers keep their historical amount unchanged; do not retroactively
-- apply the new fee rule to payouts that may already have reached Asaas.
ALTER TABLE "CouponPayout"
  ADD COLUMN "grossAmountCents" INTEGER,
  ADD COLUMN "administrativeFeeCents" INTEGER,
  ADD COLUMN "transactionFeeCents" INTEGER,
  ADD COLUMN "netAmountCents" INTEGER,
  ADD COLUMN "feeRuleVersion" TEXT;

UPDATE "CouponPayout"
SET "grossAmountCents" = "amountCents",
    "administrativeFeeCents" = 0,
    "transactionFeeCents" = 0,
    "netAmountCents" = "amountCents",
    "feeRuleVersion" = 'LEGACY_NO_FEE_V1';

ALTER TABLE "CouponPayout"
  ALTER COLUMN "grossAmountCents" SET NOT NULL,
  ALTER COLUMN "administrativeFeeCents" SET NOT NULL,
  ALTER COLUMN "transactionFeeCents" SET NOT NULL,
  ALTER COLUMN "netAmountCents" SET NOT NULL,
  ALTER COLUMN "feeRuleVersion" SET NOT NULL;

ALTER TABLE "CouponPayoutTransferAttempt"
  ADD COLUMN "grossAmountCents" INTEGER,
  ADD COLUMN "administrativeFeeCents" INTEGER,
  ADD COLUMN "transactionFeeCents" INTEGER,
  ADD COLUMN "netAmountCents" INTEGER,
  ADD COLUMN "feeRuleVersion" TEXT;

UPDATE "CouponPayoutTransferAttempt"
SET "grossAmountCents" = "amountCents",
    "administrativeFeeCents" = 0,
    "transactionFeeCents" = 0,
    "netAmountCents" = "amountCents",
    "feeRuleVersion" = 'LEGACY_NO_FEE_V1';

ALTER TABLE "CouponPayoutTransferAttempt"
  ALTER COLUMN "grossAmountCents" SET NOT NULL,
  ALTER COLUMN "administrativeFeeCents" SET NOT NULL,
  ALTER COLUMN "transactionFeeCents" SET NOT NULL,
  ALTER COLUMN "netAmountCents" SET NOT NULL,
  ALTER COLUMN "feeRuleVersion" SET NOT NULL;
