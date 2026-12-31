-- AlterTable
ALTER TABLE "RequestHistory" ADD COLUMN     "authType" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "errorCategory" TEXT,
ADD COLUMN     "responseBody" TEXT,
ADD COLUMN     "responseHeaders" JSONB,
ADD COLUMN     "sizeBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "success" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "RequestHistory_userId_idx" ON "RequestHistory"("userId");

-- CreateIndex
CREATE INDEX "RequestHistory_executedAt_idx" ON "RequestHistory"("executedAt");

-- CreateIndex
CREATE INDEX "RequestHistory_userId_method_idx" ON "RequestHistory"("userId", "method");

-- CreateIndex
CREATE INDEX "RequestHistory_userId_status_idx" ON "RequestHistory"("userId", "status");

-- CreateIndex
CREATE INDEX "RequestHistory_userId_success_idx" ON "RequestHistory"("userId", "success");
