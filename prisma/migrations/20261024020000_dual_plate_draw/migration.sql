-- The plate-based game was retired before the current numeric-only platform.
-- Keep only the temporary schema shape needed by the following cleanup migration;
-- the new APE database contains no historical ParticipationLine records to classify.
ALTER TABLE "Round" RENAME COLUMN "resultPlate" TO "resultMercosurPlate";
ALTER TABLE "Round" ADD COLUMN "resultLegacyPlate" TEXT;
CREATE TYPE "PlateFormat" AS ENUM ('LEGACY', 'MERCOSUR');
ALTER TABLE "ParticipationLine" ADD COLUMN "plateFormat" "PlateFormat";
ALTER TABLE "ParticipationLine" ALTER COLUMN "plateFormat" SET NOT NULL;
