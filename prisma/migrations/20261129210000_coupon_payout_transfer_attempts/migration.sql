CREATE TABLE "CouponPayoutTransferAttempt" (
    "id" TEXT NOT NULL,
    "payoutId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "externalReference" TEXT NOT NULL,
    "provider" TEXT,
    "providerTransferId" TEXT,
    "status" "CouponPayoutStatus" NOT NULL DEFAULT 'PENDING',
    "providerStatus" TEXT,
    "providerReceiptUrl" TEXT,
    "providerFailureReason" TEXT,
    "amountCents" INTEGER NOT NULL,
    "pixKeyCiphertext" TEXT,
    "pixKeyMasked" TEXT,
    "pixKeyType" TEXT,
    "requestedAt" TIMESTAMP(3),
    "lastReconciledAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "authorizedById" TEXT,
    "authorizedAt" TIMESTAMP(3),
    "authorizationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CouponPayoutTransferAttempt_pkey" PRIMARY KEY ("id")
);

-- No historical payouts exist in the clean-start database. New transfers create
-- their first attempt through the application flow.\n\nCREATE UNIQUE INDEX "CouponPayoutTransferAttempt_idempotencyKey_key"
    ON "CouponPayoutTransferAttempt"("idempotencyKey");
CREATE UNIQUE INDEX "CouponPayoutTransferAttempt_providerTransferId_key"
    ON "CouponPayoutTransferAttempt"("providerTransferId");
CREATE UNIQUE INDEX "CouponPayoutTransferAttempt_payoutId_attemptNumber_key"
    ON "CouponPayoutTransferAttempt"("payoutId", "attemptNumber");
CREATE INDEX "CouponPayoutTransferAttempt_payoutId_status_attemptNumber_idx"
    ON "CouponPayoutTransferAttempt"("payoutId", "status", "attemptNumber");
CREATE INDEX "CouponPayoutTransferAttempt_externalReference_requestedAt_idx"
    ON "CouponPayoutTransferAttempt"("externalReference", "requestedAt");
CREATE INDEX "CouponPayoutTransferAttempt_status_updatedAt_idx"
    ON "CouponPayoutTransferAttempt"("status", "updatedAt");

ALTER TABLE "CouponPayoutTransferAttempt"
    ADD CONSTRAINT "CouponPayoutTransferAttempt_payoutId_fkey"
    FOREIGN KEY ("payoutId") REFERENCES "CouponPayout"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CouponPayoutTransferAttempt"
    ADD CONSTRAINT "CouponPayoutTransferAttempt_authorizedById_fkey"
    FOREIGN KEY ("authorizedById") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
