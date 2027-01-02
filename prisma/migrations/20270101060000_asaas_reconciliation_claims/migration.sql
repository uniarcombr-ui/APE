-- Add independent reconciliation cursors for numeric prize batches and wallet withdrawals.
-- The cursors are operational claims only; they do not change financial status or transfer data.
ALTER TABLE "PrizePaymentBatch"
  ADD COLUMN "lastReconciledAt" TIMESTAMP(3);

ALTER TABLE "Withdrawal"
  ADD COLUMN "lastReconciledAt" TIMESTAMP(3);

CREATE INDEX "PrizePaymentBatch_status_lastReconciledAt_requestedAt_idx"
  ON "PrizePaymentBatch"("status", "lastReconciledAt", "requestedAt");

CREATE INDEX "Withdrawal_status_lastReconciledAt_transferRequestedAt_idx"
  ON "Withdrawal"("status", "lastReconciledAt", "transferRequestedAt");
