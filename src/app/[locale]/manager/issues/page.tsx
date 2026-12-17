import { Suspense } from "react";
import { Cp3ManagerNav } from "@/components/manager/cp3-live-manager";
import { ManagerQueue } from "@/components/manager/manager-queue";

export default function ManagerIssuesPage() {
  return <><Cp3ManagerNav /><Suspense><ManagerQueue /></Suspense></>;
}
