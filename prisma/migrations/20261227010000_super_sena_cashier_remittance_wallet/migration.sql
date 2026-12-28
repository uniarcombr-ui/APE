-- Super Sena cashier closeout, remittance charge and locked commission wallet.
-- Existing settlement history is retained; legacy rows receive deterministic keys.
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'CASHIER_COMMISSION_CREDIT';

ALTER TABLE "CashierSettlement"
  ALTER COLUMN "adminId" DROP NOT NULL,
  ADD COLUMN "periodStartAt" TIMESTAMP(3) NOT NULL DEFAULT '1970-01-01 00:00:00',
  ADD COLUMN "businessDate" DATE NOT NULL DEFAULT DATE '1970-01-01',
  ADD COLUMN "idempotencyKey" TEXT;

WITH ordered AS (
  SELECT "id", "cashierId", "settledAt",
         LAG("settledAt") OVER (PARTITION BY "cashierId" ORDER BY "settledAt", "id") AS previous_settlement
  FROM "CashierSettlement"
)
UPDATE "CashierSettlement" AS settlement
SET "periodStartAt" = COALESCE(ordered.previous_settlement, TIMESTAMP '1970-01-01 00:00:00'),
    "businessDate" = (ordered."settledAt" AT TIME ZONE 'America/Sao_Paulo')::date,
    "idempotencyKey" = 'legacy:settlement:' || settlement."id"
FROM ordered
WHERE settlement."id" = ordered."id";

ALTER TABLE "CashierSettlement"
  ALTER COLUMN "idempotencyKey" SET NOT NULL;

CREATE UNIQUE INDEX "CashierSettlement_idempotencyKey_key"
  ON "CashierSettlement"("idempotencyKey");
CREATE INDEX "CashierSettlement_cashierId_businessDate_idx"
  ON "CashierSettlement"("cashierId", "businessDate");

ALTER TABLE "LedgerEntry"
  ADD COLUMN "settlementId" TEXT,
  ADD COLUMN "productCode" TEXT,
  ADD COLUMN "availableAt" TIMESTAMP(3);

CREATE INDEX "LedgerEntry_userId_availableAt_createdAt_idx"
  ON "LedgerEntry"("userId", "availableAt", "createdAt");
CREATE INDEX "LedgerEntry_settlementId_idx"
  ON "LedgerEntry"("settlementId");

ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT "LedgerEntry_settlementId_fkey"
  FOREIGN KEY ("settlementId") REFERENCES "CashierSettlement"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "CashierRemittanceCharge" (
  "id" TEXT NOT NULL,
  "settlementId" TEXT NOT NULL,
  "cashierId" TEXT NOT NULL,
  "productCode" TEXT NOT NULL DEFAULT 'SUPER_SENA',
  "provider" TEXT NOT NULL DEFAULT 'MERCADO_PAGO',
  "providerOrderId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "pixCopyPaste" TEXT,
  "pixQrCodeBase64" TEXT,
  "pixTicketUrl" TEXT,
  "providerStatus" TEXT,
  "confirmedAt" TIMESTAMP(3),
  "manuallyConfirmedAt" TIMESTAMP(3),
  "confirmedById" TEXT,
  "confirmationReference" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CashierRemittanceCharge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CashierRemittanceCharge_amountCents_check" CHECK ("amountCents" >= 0),
  CONSTRAINT "CashierRemittanceCharge_settlementId_fkey"
    FOREIGN KEY ("settlementId") REFERENCES "CashierSettlement"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CashierRemittanceCharge_confirmedById_fkey"
    FOREIGN KEY ("confirmedById") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CashierRemittanceCharge_settlementId_key"
  ON "CashierRemittanceCharge"("settlementId");
CREATE UNIQUE INDEX "CashierRemittanceCharge_providerOrderId_key"
  ON "CashierRemittanceCharge"("providerOrderId");
CREATE UNIQUE INDEX "CashierRemittanceCharge_idempotencyKey_key"
  ON "CashierRemittanceCharge"("idempotencyKey");
CREATE INDEX "CashierRemittanceCharge_cashierId_productCode_status_createdAt_idx"
  ON "CashierRemittanceCharge"("cashierId", "productCode", "status", "createdAt");
CREATE INDEX "CashierRemittanceCharge_provider_status_updatedAt_idx"
  ON "CashierRemittanceCharge"("provider", "status", "updatedAt");
