-- AlterTable
ALTER TABLE "KbDocument" ADD COLUMN     "error" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'ready';
