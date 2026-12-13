-- CreateEnum
CREATE TYPE "FeedbackOutcome" AS ENUM ('SATISFIED', 'UNSATISFACTORY');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('ISSUE_ASSIGNED', 'ISSUE_STATUS_CHANGED', 'OUTCOME_FEEDBACK_UNSATISFACTORY');

-- AlterTable
ALTER TABLE "Issue" ADD COLUMN     "currentCloseEventId" UUID;

-- CreateTable
CREATE TABLE "IssueFollow" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "issueId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IssueFollow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClosureParticipant" (
    "closeEventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "anchorIssueIds" UUID[],

    CONSTRAINT "ClosureParticipant_pkey" PRIMARY KEY ("closeEventId","userId")
);

-- CreateTable
CREATE TABLE "OutcomeFeedback" (
    "id" UUID NOT NULL,
    "closeEventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "outcome" "FeedbackOutcome" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedByUserId" UUID,
    "reviewNote" TEXT,

    CONSTRAINT "OutcomeFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "recipientUserId" UUID NOT NULL,
    "issueId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "issueEventId" UUID,
    "feedbackId" UUID,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IssueFollow_userId_createdAt_id_idx" ON "IssueFollow"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "IssueFollow_issueId_idx" ON "IssueFollow"("issueId");

-- CreateIndex
CREATE UNIQUE INDEX "IssueFollow_userId_issueId_key" ON "IssueFollow"("userId", "issueId");

-- CreateIndex
CREATE INDEX "ClosureParticipant_userId_idx" ON "ClosureParticipant"("userId");

-- CreateIndex
CREATE INDEX "OutcomeFeedback_reviewedAt_createdAt_idx" ON "OutcomeFeedback"("reviewedAt", "createdAt");

-- CreateIndex
CREATE INDEX "OutcomeFeedback_userId_createdAt_idx" ON "OutcomeFeedback"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutcomeFeedback_closeEventId_userId_key" ON "OutcomeFeedback"("closeEventId", "userId");

-- CreateIndex
CREATE INDEX "Notification_recipientUserId_createdAt_id_idx" ON "Notification"("recipientUserId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Notification_recipientUserId_readAt_idx" ON "Notification"("recipientUserId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_issueId_idx" ON "Notification"("issueId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_recipientUserId_issueEventId_type_key" ON "Notification"("recipientUserId", "issueEventId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_recipientUserId_feedbackId_type_key" ON "Notification"("recipientUserId", "feedbackId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Issue_currentCloseEventId_key" ON "Issue"("currentCloseEventId");

-- AddForeignKey
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_currentCloseEventId_fkey" FOREIGN KEY ("currentCloseEventId") REFERENCES "IssueEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssueFollow" ADD CONSTRAINT "IssueFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssueFollow" ADD CONSTRAINT "IssueFollow_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClosureParticipant" ADD CONSTRAINT "ClosureParticipant_closeEventId_fkey" FOREIGN KEY ("closeEventId") REFERENCES "IssueEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClosureParticipant" ADD CONSTRAINT "ClosureParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutcomeFeedback" ADD CONSTRAINT "OutcomeFeedback_closeEventId_userId_fkey" FOREIGN KEY ("closeEventId", "userId") REFERENCES "ClosureParticipant"("closeEventId", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutcomeFeedback" ADD CONSTRAINT "OutcomeFeedback_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_issueEventId_fkey" FOREIGN KEY ("issueEventId") REFERENCES "IssueEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "OutcomeFeedback"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Additional invariants not expressible in the Prisma schema.
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_current_closure_status_check"
    CHECK ("currentCloseEventId" IS NULL OR ("status" = 'CLOSED' AND "closedAt" IS NOT NULL));
ALTER TABLE "ClosureParticipant" ADD CONSTRAINT "ClosureParticipant_anchors_check"
    CHECK ("anchorIssueIds" IS NOT NULL AND cardinality("anchorIssueIds") > 0 AND array_position("anchorIssueIds", NULL) IS NULL);
ALTER TABLE "OutcomeFeedback" ADD CONSTRAINT "OutcomeFeedback_reason_check"
    CHECK ("outcome" <> 'UNSATISFACTORY' OR ("note" IS NOT NULL AND length(btrim("note")) > 0));
ALTER TABLE "OutcomeFeedback" ADD CONSTRAINT "OutcomeFeedback_review_check"
    CHECK (("reviewedAt" IS NULL AND "reviewedByUserId" IS NULL AND "reviewNote" IS NULL)
        OR ("reviewedAt" IS NOT NULL AND "reviewedByUserId" IS NOT NULL));
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_origin_check"
    CHECK (("type" = 'OUTCOME_FEEDBACK_UNSATISFACTORY' AND "feedbackId" IS NOT NULL AND "issueEventId" IS NULL)
        OR ("type" IN ('ISSUE_ASSIGNED', 'ISSUE_STATUS_CHANGED') AND "issueEventId" IS NOT NULL AND "feedbackId" IS NULL));
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_payload_object_check"
    CHECK (jsonb_typeof("payload") = 'object');
