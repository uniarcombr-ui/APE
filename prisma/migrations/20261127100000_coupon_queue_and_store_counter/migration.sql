-- Start with an empty global queue. The first batch is created only after
-- the Administrator General saves an explicit draw configuration.
CREATE TABLE "CouponQueueState" (
  "id" TEXT NOT NULL,
  "currentBatchId" TEXT,
  "currentBatchSequence" INTEGER NOT NULL,
  "currentBatchCount" INTEGER NOT NULL DEFAULT 0,
  "nextBatchSequence" INTEGER NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CouponQueueState_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CouponQueueState_count_check" CHECK ("currentBatchCount" >= 0 AND "currentBatchCount" <= 100000),
  CONSTRAINT "CouponQueueState_sequence_check" CHECK ("currentBatchSequence" > 0 AND "nextBatchSequence" > 0)
);

INSERT INTO "CouponQueueState" (
  "id", "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence"
) VALUES ('global', NULL, 1, 0, 1);
