import type { NextRequest } from "next/server";
import { ApiError, body, handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { getDb } from "@/lib/db";
import { validateReportInput } from "@/lib/report-input";
import { recurrenceParent } from "@/lib/cp4/recurrence";
import { requireSameOrigin } from "@/lib/cp3/http";
import { attachReportPhotos, parseReportPhotoIds, photoConflict } from "@/lib/photo-service";

export function POST(request: NextRequest) {
  return handle(async requestId => {
    requireSameOrigin(request);
    const user = await currentUser(request);
    const { photoIds, recurrenceOfIssueId, recurrenceOfCloseEventId, ...input } = await body(request);
    if (recurrenceOfCloseEventId !== undefined && recurrenceOfIssueId === undefined) throw new ApiError(422, "INVALID_RECURRENCE", "Thiếu phiếu trước");
    const ids = parseReportPhotoIds(photoIds);
    const result = await getDb().$transaction(async tx => {
      const { description, place, proposedCategoryId } = await validateReportInput(tx, input);
      const recurring = recurrenceOfIssueId === undefined ? null : await recurrenceParent(tx, user, recurrenceOfIssueId, recurrenceOfCloseEventId);
      const report = await tx.report.create({
        data: { reporterId: user.id, description, proposedCategoryId, ...place },
        select: { id: true, submittedAt: true },
      });
      const issue = await tx.issue.create({
        data: { originReportId: report.id, status: "SUBMITTED", recurrenceOfIssueId: recurring?.issueId, events: { create: {
          actorUserId: user.id, eventType: "REPORT_SUBMITTED", details: { reportId: report.id, ...(recurring ? { recurrenceOfIssueId: recurring.issueId, priorCloseEventId: recurring.closeEventId } : {}) },
        } } }, select: { id: true, status: true, recurrenceOfIssueId: true },
      });
      await attachReportPhotos(tx, user.id, report.id, ids);
      return { report, issue: { id: issue.id, status: issue.status, ...(recurring ? { recurrenceOfIssueId: issue.recurrenceOfIssueId } : {}) } };
    }, { isolationLevel: "Serializable" }).catch(photoConflict);
    return json({ ...result, requestId }, 201);
  });
}
