ALTER TABLE "User"
  ADD COLUMN "pixKeyEncrypted" TEXT,
  ADD COLUMN "pixKeyType" TEXT,
  ADD COLUMN "pixKeyMasked" TEXT,
  ADD COLUMN "withdrawalBlockedUntil" TIMESTAMP(3);

CREATE INDEX "User_withdrawalBlockedUntil_idx" ON "User"("withdrawalBlockedUntil");
