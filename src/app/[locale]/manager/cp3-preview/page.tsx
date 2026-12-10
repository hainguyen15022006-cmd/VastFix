import { notFound } from "next/navigation";
import { Cp3ManagerPreview } from "@/components/manager/cp3-manager-preview";

export default function Cp3PreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <Cp3ManagerPreview />;
}
