-- Persist the immutable gross/fee/net breakdown for each Pix Prêmio redemption.
-- No payout or transfer-attempt history exists in the clean-start APE database;
-- every new record is created with its actual fee snapshot by the application.
ALTER TABLE "CouponPayout"
  ADD COLUMN "grossAmountCents" INTEGER NOT NULL,
  ADD COLUMN "administrativeFeeCents" INTEGER NOT NULL,
  ADD COLUMN "transactionFeeCents" INTEGER NOT NULL,
  ADD COLUMN "netAmountCents" INTEGER NOT NULL,
  ADD COLUMN "feeRuleVersion" TEXT NOT NULL;

ALTER TABLE "CouponPayoutTransferAttempt"
  ADD COLUMN "grossAmountCents" INTEGER NOT NULL,
  ADD COLUMN "administrativeFeeCents" INTEGER NOT NULL,
  ADD COLUMN "transactionFeeCents" INTEGER NOT NULL,
  ADD COLUMN "netAmountCents" INTEGER NOT NULL,
  ADD COLUMN "feeRuleVersion" TEXT NOT NULL;
