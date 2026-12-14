import { ReportForm } from "@/components/reporter/report-form";
import { uuid } from "@/lib/cp2-api";

export default async function NewReport({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const id = query.recurrenceOfIssueId;
  const closeEventId = query.recurrenceOfCloseEventId;
  const recurrence = uuid(id) && uuid(closeEventId) ? { id, closeEventId } : undefined;
  return <ReportForm key={recurrence?.id + ":" + recurrence?.closeEventId} recurrence={recurrence} />;
}
