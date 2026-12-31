-- Persist the lucky number assigned to each Pix Prêmio title within its global batch.
ALTER TABLE "Coupon"
ADD COLUMN "numberInBatch" INTEGER;

-- Backfill existing rows deterministically before enforcing the required value.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "batchId" ORDER BY "issuedAt" ASC, "id" ASC)::INTEGER AS position
  FROM "Coupon"
)
UPDATE "Coupon" AS coupon
SET "numberInBatch" = ranked.position
FROM ranked
WHERE ranked."id" = coupon."id";

ALTER TABLE "Coupon"
ALTER COLUMN "numberInBatch" SET NOT NULL;

CREATE UNIQUE INDEX "Coupon_batchId_numberInBatch_key"
ON "Coupon"("batchId", "numberInBatch");
