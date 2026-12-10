import { Suspense } from "react";
import { ManagerQueue } from "@/components/manager/manager-queue";

export default function ManagerIssuesPage() {
  return <Suspense><ManagerQueue /></Suspense>;
}
