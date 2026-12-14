import { redirect } from "next/navigation";
import { CrumbTrail } from "../../../../../components/AppShell";
import { IntegrationMark } from "../../../../../components/Marks";
import { DraftMark, NewPolicyForm } from "../../../../../components/NewPolicy";
import { hereAccount, requireAccount } from "../../../../../lib/guard";
import { accountScope } from "../../../../../lib/integration-scope";
import { listPolicies, policyIntegrations } from "../../../../../lib/policies";
import { kindTotals, policyTools } from "../../../../../lib/policy-pages";

const ERRORS: Record<string, string> = {
  name: "Name it with letters and numbers, for example read_only.",
  taken: "You already have a policy with that name for this app.",
};

// A new policy, in two steps: pick the app (each has its own MCP tools), then
// (?app=) name it and allow tools. The form is kept as a draft per app, so
// going back to the list and in again loses nothing.
export default async function NewPolicyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const acct = await hereAccount();
  const { user, acct: ws } = await requireAccount();
  if (ws.orgRole !== "owner") redirect(`${acct}/policies`);
  const query = await searchParams;
  const found = await policyIntegrations(ws.organizationId);
  if (!found.length) redirect(`${acct}/policies`);
  // ?app=<slug>; two publishers' integrations of one app are told apart by name.
  const apps = found.map((i) => {
    const shared = found.filter((o) => o.slug === i.slug).length > 1;
    return { ...i, ref: shared ? `${i.ns}/${i.slug}` : i.slug, label: shared ? `${i.title} (@${i.ns})` : i.title };
  });
  const app = apps.find((a) => a.ref === query.app);
  const here = `${acct}/policies/new`;

  if (!app) {
    const counts = await Promise.all(apps.map(async (a) => Object.values(await kindTotals(a.id)).reduce((t, n) => t + n, 0)));
    return (
      <div className="zq-add">
        <CrumbTrail items={[{ text: "New policy" }]} />
        <section className="zq-add-part">
          <h2 className="zq-add-h">Choose an app</h2>
          <div className="zq-add-list">
            {apps.map((a, n) => (
              <a key={a.id} className="zq-add-row" href={`${here}?app=${encodeURIComponent(a.ref)}`}>
                <IntegrationMark slug={a.slug} name={a.title} logo={a.logoUrl} size={24} />
                <span className="t">
                  <b>{a.label}</b>
                  <small>
                    {counts[n]} MCP tool{counts[n] === 1 ? "" : "s"}
                  </small>
                </span>
                <DraftMark organizationId={ws.organizationId} integrationId={a.id} />
              </a>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const [tools, policies, { workspaceIds }] = await Promise.all([
    policyTools(app.id, [], null),
    listPolicies(ws.organizationId),
    accountScope(user.id, ws),
  ]);
  const presets = [
    { label: "Nothing", allow: [] as string[] },
    { label: "All read", allow: tools.filter((t) => t.kind === "read").map((t) => t.name) },
    ...policies.filter((p) => p.integrationId === app.id).map((p) => ({ label: p.name, allow: p.allow })),
  ];

  return (
    <>
      <CrumbTrail items={[{ text: "New policy", href: here }, { text: app.label }]} />
      <NewPolicyForm
        organizationId={ws.organizationId}
        integrationId={app.id}
        appRef={app.ref}
        prefix={`@${ws.organizationSlug}/${app.slug}.policy.`}
        workspaceIds={workspaceIds}
        tools={tools}
        presets={presets}
        error={typeof query.error === "string" ? ERRORS[query.error] : undefined}
      />
    </>
  );
}
