import { redirect } from "next/navigation";
import { AddApp } from "../../../../../components/AddApp";
import { accountHref, requireAccount } from "../../../../../lib/guard";

export const metadata = { title: "Add an app" };

export default async function AccountAddAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { acct } = await requireAccount();
  const base = accountHref(acct);
  if (acct.orgRole !== "owner") redirect(`${base}/apps`);
  return (
    <AddApp
      base={base}
      account={acct.organizationSlug}
      organizationId={acct.organizationId}
      workspace={null}
      canConnect
      canImport
      params={await searchParams}
    />
  );
}
