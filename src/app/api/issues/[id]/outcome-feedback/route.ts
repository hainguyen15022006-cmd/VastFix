import type { NextRequest } from "next/server";
import { body, handle, json } from "@/lib/api";
import { ownOutcomeFeedback, submitOutcomeFeedback } from "@/lib/cp3/feedback";
import { requireSameOrigin } from "@/lib/cp3/http";
import { currentUser } from "@/lib/current-user";
import type { IssueContext } from "@/lib/workflow/http";

export function GET(request: NextRequest, context: IssueContext) {
  return handle(async requestId => {
    const user = await currentUser(request);
    const { id } = await context.params;
    const item = await ownOutcomeFeedback(user.id, id, request.nextUrl.searchParams.get("closeEventId"));
    return json({ item, requestId });
  });
}

export function POST(request: NextRequest, context: IssueContext) {
  return handle(async requestId => {
    const user = await currentUser(request);
    requireSameOrigin(request);
    const { id } = await context.params;
    const { item, created } = await submitOutcomeFeedback(user.id, id, await body(request));
    const { reviewNote: _note, reviewedByUserId: _reviewer, ...visible } = item;
    return json({ item: visible, requestId }, created ? 201 : 200);
  });
}
