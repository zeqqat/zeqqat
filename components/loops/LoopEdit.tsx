import { notFound, redirect } from "next/navigation";
import { CrumbLast, CrumbTrail } from "../AppShell";
import { CopyButton } from "../CopyButton";
import { loopRights, loopWorkspaces } from "../../lib/loops/pages";
import { getLoopBySlug } from "../../lib/loops/store";
import { LoopEditor } from "./LoopEditor";
import { loopScope } from "./LoopPage";

// Making a loop: with your AI, which looks up the tools and writes the
// workflow steps, or by hand in the same form Edit uses.
export const NEW_LOOP_PROMPT = "Make a Zeqqat loop with me. Ask me what number I want to move, suggest the steps, and save it when I agree.";

export async function NewLoopPage({ scope }: { scope: "account" | "workspace" }) {
  const { user, acct, ws, base } = await loopScope(scope);
  if (!(await loopRights(user.id, acct)).edit) redirect(base);
  const workspaces = await loopWorkspaces(user.id, acct.organizationId);
  return (
    <div className="zq-lp-col">
      <CrumbLast text="New loop" />
      <section className="zq-lp-box">
        <h2 className="zq-lp-h">With your AI</h2>
        <p>Paste this into Claude, ChatGPT or any AI connected to Zeqqat. It finds the right tools and saves the loop here.</p>
        <pre tabIndex={0}>{NEW_LOOP_PROMPT}</pre>
        <div className="zq-lp-btns">
          <CopyButton text={NEW_LOOP_PROMPT} label="Copy prompt" className="zq-action zq-action-primary" />
        </div>
      </section>
      <details className="zq-lp-box">
        <summary className="zq-lp-h">Write it yourself</summary>
        <LoopEditor base={base} workspaces={workspaces} workspaceId={ws?.workspaceId ?? null} />
      </details>
    </div>
  );
}

export async function EditLoopPage({ slug, scope }: { slug: string; scope: "account" | "workspace" }) {
  const { user, acct, base } = await loopScope(scope);
  const l = await getLoopBySlug(acct.organizationSlug, slug);
  if (!l || l.organizationId !== acct.organizationId) notFound();
  if (!(await loopRights(user.id, acct)).edit) redirect(`${base}/${slug}?error=no_access`);
  return (
    <div className="zq-lp-col">
      <CrumbTrail items={[{ text: l.name, href: `${base}/${l.slug}` }, { text: "Edit" }]} />
      <section className="zq-lp-box">
        <LoopEditor
          base={base}
          loop={{ id: l.id, slug: l.slug, name: l.name, description: l.description, kind: l.kind as "growth", def: l.def }}
          workspaces={await loopWorkspaces(user.id, acct.organizationId)}
          workspaceId={l.workspaceId}
        />
      </section>
    </div>
  );
}
