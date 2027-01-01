-- Persist the fee snapshot for each digital Player prize credit.
-- Existing credits are historical and must not be retroactively charged.
ALTER TABLE "NumericParticipationLine"
  ADD COLUMN "prizeAdministrativeFeeCents" INTEGER,
  ADD COLUMN "prizeTransactionFeeCents" INTEGER,
  ADD COLUMN "prizeNetCents" INTEGER,
  ADD COLUMN "prizeFeeRuleVersion" TEXT;

UPDATE "NumericParticipationLine"
SET "prizeAdministrativeFeeCents" = 0,
    "prizeTransactionFeeCents" = 0,
    "prizeNetCents" = COALESCE("prizeCents", 0),
    "prizeFeeRuleVersion" = 'LEGACY_NO_FEE_V1';

ALTER TABLE "NumericParticipationLine"
  ALTER COLUMN "prizeAdministrativeFeeCents" SET NOT NULL,
  ALTER COLUMN "prizeTransactionFeeCents" SET NOT NULL,
  ALTER COLUMN "prizeNetCents" SET NOT NULL,
  ALTER COLUMN "prizeFeeRuleVersion" SET NOT NULL;
