/*
  Warnings:

  - Added the required column `filename` to the `MediaItem` table without a default value. This is not possible if the table is not empty.
  - Added the required column `order` to the `MediaItem` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sizeBytes` to the `MediaItem` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Answer" ADD COLUMN     "humanizeChunks" JSONB,
ADD COLUMN     "humanizeError" TEXT;

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "failedStage" "JobStage";

-- AlterTable
ALTER TABLE "MediaItem" ADD COLUMN     "filename" TEXT NOT NULL,
ADD COLUMN     "order" INTEGER NOT NULL,
ADD COLUMN     "sizeBytes" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "Job_createdAt_idx" ON "Job"("createdAt");
