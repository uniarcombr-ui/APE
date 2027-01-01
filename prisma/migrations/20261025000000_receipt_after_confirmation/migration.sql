-- Receipts are nullable until payment confirmation in the current schema.
-- The APE database starts empty, so there are no pending historical purchases
-- whose pre-issued receipt codes need clearing.
ALTER TABLE "Purchase" ALTER COLUMN "receiptCode" DROP NOT NULL;
