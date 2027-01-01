-- Persist the current fee snapshot for each numeric prize.
ALTER TABLE "NumericParticipationLine"
  ADD COLUMN "prizeAdministrativeFeeCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "prizeTransactionFeeCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "prizeNetCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "prizeFeeRuleVersion" TEXT NOT NULL DEFAULT 'PRIZE_REDEMPTION_FEES_10_PERCENT_V1';
