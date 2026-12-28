-- Keep cashier settlement periods isolated by product while retaining one shared wallet.
ALTER TABLE "CashierSettlement"
  ADD COLUMN "productCode" TEXT NOT NULL DEFAULT 'SUPER_SENA';

DROP INDEX IF EXISTS "CashierSettlement_cashierId_businessDate_idx";
CREATE INDEX "CashierSettlement_cashierId_productCode_businessDate_idx"
  ON "CashierSettlement"("cashierId", "productCode", "businessDate");
CREATE INDEX "CashierSettlement_cashierId_productCode_settledAt_idx"
  ON "CashierSettlement"("cashierId", "productCode", "settledAt");
