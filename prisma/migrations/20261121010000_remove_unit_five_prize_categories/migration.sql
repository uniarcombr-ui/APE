-- Remove the retired unit prize category from the clean-start numeric schema.
-- There are no existing participation lines, purchase intents or saved settings
-- to redistribute or rewrite in the new APE database.
ALTER TABLE "NumericParticipationLine" DROP COLUMN "unitCents";
