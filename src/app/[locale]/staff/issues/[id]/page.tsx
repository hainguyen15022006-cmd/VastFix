import { Cp2Detail } from "@/components/reporter/cp2-detail";
export default async function JobDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Cp2Detail key={id} id={id} staff />;
}
