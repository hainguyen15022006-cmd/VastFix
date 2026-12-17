import { Cp3IssueSummary } from "@/components/shared/cp3-issue-summary";

export default async function IssueSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Cp3IssueSummary key={id} id={id} />;
}
