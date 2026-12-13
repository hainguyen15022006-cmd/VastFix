import { Cp3LiveFeedbackDetail } from "@/components/manager/cp3-live-manager";

export default async function ManagerFeedbackDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Cp3LiveFeedbackDetail key={id} id={id} />;
}
