import { Cp3ManagerNav } from "@/components/manager/cp3-live-manager";
import { ScopedIssues } from "@/components/reporter/scoped-issues";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const values = Object.fromEntries(Object.entries(await searchParams).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return <><Cp3ManagerNav /><ScopedIssues manager key={JSON.stringify(values)} filters={values} /></>;
}
