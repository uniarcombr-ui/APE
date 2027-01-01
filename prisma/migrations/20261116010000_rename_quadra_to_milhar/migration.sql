-- Rename the four-digit prize category in the schema. The new APE database
-- contains no numeric participation or settings history requiring JSON backfills.
ALTER TABLE "NumericParticipationLine"
  RENAME COLUMN "quadraCents" TO "milharCents";
