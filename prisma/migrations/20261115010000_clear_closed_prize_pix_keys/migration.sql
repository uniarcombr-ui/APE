-- No historical payout requests exist in the clean-start APE database.
-- Keep the nullable schema transition without attempting to scrub nonexistent rows.
ALTER TABLE "PrizePaymentRequest"
  ALTER COLUMN "pixKeyEncrypted" DROP NOT NULL;
