-- CreateEnum
CREATE TYPE "SlaDeadlineSource" AS ENUM ('CALCULATED', 'MANUAL_OVERRIDE', 'LEGACY_MANUAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'SLA_NEAR_DUE';
ALTER TYPE "NotificationType" ADD VALUE 'SLA_OVERDUE';

-- AlterTable
ALTER TABLE "Building" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Floor" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Area" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "deadlineRevisionId" UUID;

-- CreateTable
CREATE TABLE "CatalogEvent" (
    "id" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlaPolicy" (
    "id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "p0Minutes" INTEGER NOT NULL DEFAULT 240,
    "p1Minutes" INTEGER NOT NULL DEFAULT 480,
    "p2Minutes" INTEGER NOT NULL DEFAULT 1440,
    "calendar" JSONB NOT NULL,
    "nearDueMinutes" INTEGER NOT NULL DEFAULT 60,
    "provisional" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT NOT NULL,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IssueSlaCycle" (
    "id" UUID NOT NULL,
    "issueId" UUID NOT NULL,
    "cycleNo" INTEGER NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "startReason" TEXT NOT NULL,

    CONSTRAINT "IssueSlaCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlaDeadlineRevision" (
    "id" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "policyId" UUID,
    "priority" "Priority" NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "source" "SlaDeadlineSource" NOT NULL,
    "overrideReason" TEXT,
    "changedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlaDeadlineRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogEvent_entityType_entityId_createdAt_idx" ON "CatalogEvent"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SlaPolicy_revision_key" ON "SlaPolicy"("revision");

-- CreateIndex
CREATE INDEX "IssueSlaCycle_issueId_endedAt_idx" ON "IssueSlaCycle"("issueId", "endedAt");

-- CreateIndex
CREATE UNIQUE INDEX "IssueSlaCycle_issueId_cycleNo_key" ON "IssueSlaCycle"("issueId", "cycleNo");

-- CreateIndex
CREATE INDEX "SlaDeadlineRevision_dueAt_idx" ON "SlaDeadlineRevision"("dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "SlaDeadlineRevision_cycleId_revision_key" ON "SlaDeadlineRevision"("cycleId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_recipientUserId_deadlineRevisionId_type_key" ON "Notification"("recipientUserId", "deadlineRevisionId", "type");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_deadlineRevisionId_fkey" FOREIGN KEY ("deadlineRevisionId") REFERENCES "SlaDeadlineRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogEvent" ADD CONSTRAINT "CatalogEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlaPolicy" ADD CONSTRAINT "SlaPolicy_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssueSlaCycle" ADD CONSTRAINT "IssueSlaCycle_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlaDeadlineRevision" ADD CONSTRAINT "SlaDeadlineRevision_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "IssueSlaCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlaDeadlineRevision" ADD CONSTRAINT "SlaDeadlineRevision_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "SlaPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlaDeadlineRevision" ADD CONSTRAINT "SlaDeadlineRevision_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CP3 rows retain their original notification sources. The enum comparison uses
-- text, so this migration can run as one transaction as well as Prisma deploy.
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_origin_check";
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_origin_check" CHECK (
  ("type"::text = 'OUTCOME_FEEDBACK_UNSATISFACTORY' AND "feedbackId" IS NOT NULL AND "issueEventId" IS NULL AND "deadlineRevisionId" IS NULL) OR
  ("type"::text IN ('ISSUE_ASSIGNED','ISSUE_STATUS_CHANGED') AND "issueEventId" IS NOT NULL AND "feedbackId" IS NULL AND "deadlineRevisionId" IS NULL) OR
  ("type"::text IN ('SLA_NEAR_DUE','SLA_OVERDUE') AND "deadlineRevisionId" IS NOT NULL AND "issueEventId" IS NULL AND "feedbackId" IS NULL));
ALTER TABLE "Building" ADD CONSTRAINT "Building_coordinates_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL) OR
  ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180));
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_recurrence_not_self" CHECK ("recurrenceOfIssueId" IS NULL OR "recurrenceOfIssueId" <> id);
ALTER TABLE "SlaPolicy" ADD CONSTRAINT "SlaPolicy_values_check" CHECK (
  revision > 0 AND "p0Minutes" > 0 AND "p1Minutes" > 0 AND "p2Minutes" > 0 AND "nearDueMinutes" > 0 AND jsonb_typeof(calendar) = 'object');
ALTER TABLE "IssueSlaCycle" ADD CONSTRAINT "IssueSlaCycle_dates_check" CHECK ("cycleNo" > 0 AND ("endedAt" IS NULL OR "endedAt" >= "startedAt"));
CREATE UNIQUE INDEX "IssueSlaCycle_one_open_idx" ON "IssueSlaCycle" ("issueId") WHERE "endedAt" IS NULL;
ALTER TABLE "SlaDeadlineRevision" ADD CONSTRAINT "SlaDeadlineRevision_source_check" CHECK (
  revision > 0 AND ((source = 'CALCULATED' AND "policyId" IS NOT NULL AND "overrideReason" IS NULL) OR
    (source = 'MANUAL_OVERRIDE' AND "policyId" IS NOT NULL AND "changedByUserId" IS NOT NULL AND "overrideReason" IS NOT NULL AND "overrideReason" ~ '[^[:space:]]') OR
    (source = 'LEGACY_MANUAL' AND "policyId" IS NULL)));
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
