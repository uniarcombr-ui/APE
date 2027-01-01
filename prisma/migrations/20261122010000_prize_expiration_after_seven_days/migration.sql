ALTER TABLE "Round" ADD COLUMN "resultPublishedAt" TIMESTAMP(3);

-- No completed rounds exist in the clean-start APE database. Publication time
-- is recorded by the current draw flow for every future completed round.
CREATE INDEX "Round_resultPublishedAt_idx" ON "Round"("resultPublishedAt");
