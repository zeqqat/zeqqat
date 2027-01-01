import { notFound, redirect } from "next/navigation";
import { answerLapAction, runNowAction, stopScheduleAction } from "../../lib/actions/loop-schedule";
import { listConnections } from "../../lib/connections";
import { balanceOf } from "../../lib/paid/ledger";
import { ADDRESS, dollars } from "../../lib/paid/settings";
import { needsModel } from "../../lib/loops/auto/lap";
import { LEVELS, levelModel, listModels, priceText, shortName, suggested } from "../../lib/loops/auto/models";
import { creditsOn, openRouterAccounts } from "../../lib/loops/auto/pay";
import { atText, modelName, modelOf, scheduleText, whenOf, zoneText, type Waiting } from "../../lib/loops/auto/schedule";
import { whenIn } from "../../lib/loops/auto/when";
import { runsText } from "../../lib/loops/definition";
import { loopRights } from "../../lib/loops/pages";
import { readiness } from "../../lib/loops/runtime";
import { getLoopBySlug, type LoopWithOwner } from "../../lib/loops/store";
import { reachableInstances } from "../../lib/mcp-context";
import { wsBase } from "../../lib/paths";
import { callerOfRun } from "../../lib/workflows/caller";
import { listUserWorkspaces, mayUseConnection } from "../../lib/workspace";
import { CrumbTrail } from "../AppShell";
import { JsonView } from "../activity/JsonView";
import { CopyButton } from "../CopyButton";
import { loopScope } from "./LoopPage";
import { ScheduleForm } from "./ScheduleForm";

// Having Zeqqat run a loop by itself: the box on its page, the form behind
// it, and the question a lap is waiting on.

const Hidden = ({ l, base }: { l: LoopWithOwner; base: string }) => (
  <>
    <input type="hidden" name="loop_id" value={l.id} />
    <input type="hidden" name="base" value={base} />
  </>
);

export function ScheduleBox({ l, base, edit, userId }: { l: LoopWithOwner; base: string; edit: boolean; userId: string }) {
  const s = l.schedule;
  const form = `${base}/${l.slug}/schedule`;
  if (!s?.active) {
    return (
      <section className="zq-lp-box is-row">
        <p>
          Your AI starts each lap. {l.def.trigger.type === "interval" ? `The plan is: ${lower(runsText(l.def))}.` : ""} Zeqqat can run it by itself instead.
        </p>
        {edit && (
          <a className="zq-action zq-action-sm" href={form}>
            Set a schedule
          </a>
        )}
      </section>
    );
  }
  const model = modelName(s);
  return (
    <section className="zq-lp-box">
      <h3>Runs by itself</h3>
      <p>
        {scheduleText(s)}
        {whenOf(s).every === "hours" ? "" : `, ${zoneText(s.timeZone)} time`}.{" "}
        {l.status !== "active" ? "Not while the loop is stopped." : l.waiting ? "No new lap starts until the open one is answered." : `Next lap: ${atText(s.nextAt, s.timeZone)}.`}
        {model && s.payWith !== "none" ? ` On ${model}, at most ${dollars(s.lapLimit)} a lap and ${dollars(s.monthLimit)} a month.` : ""}
      </p>
      {edit && (
        <div className="zq-lp-btns is-left">
          <a className="zq-action zq-action-sm" href={form}>
            Change
          </a>
          {s.userId === userId && l.status === "active" && !l.waiting && (
            <form action={runNowAction}>
              <Hidden l={l} base={base} />
              <button type="submit" className="zq-action zq-action-sm">
                Run a lap now
              </button>
            </form>
          )}
          <form action={stopScheduleAction}>
            <Hidden l={l} base={base} />
            <button type="submit" className="zq-action zq-action-sm">
              Stop
            </button>
          </form>
        </div>
      )}
    </section>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// What a lap is waiting on. Only the person whose access it uses answers.
export function WaitingBox({ l, base, w, userId, prompt }: { l: LoopWithOwner; base: string; w: Waiting; userId: string; prompt: string }) {
  const { ask } = w;
  const mine = w.userId === userId;
  const button = (value: string, label: string, primary = false) => (
    <button type="submit" name="answer" value={value} className={`zq-action zq-action-sm${primary ? " zq-action-primary" : ""}`}>
      {label}
    </button>
  );
  return (
    <section className="zq-lp-box is-ask" id="waiting">
      <h3>{ask.kind === "your_ai" ? "Your AI’s turn" : "Waiting for you"}</h3>
      <p>{ask.kind === "your_ai" ? ask.why : ask.question}</p>
      {ask.kind === "change" && (
        <details>
          <summary>What would be sent</summary>
          <div className="zq-json-box">
            <JsonView value={ask.inputs ?? {}} />
          </div>
        </details>
      )}
      {ask.kind === "your_ai" && (
        <>
          <p>Paste this into your AI. It picks the lap up where Zeqqat stopped.</p>
          <pre tabIndex={0}>{prompt}</pre>
        </>
      )}
      {mine ? (
        <form action={answerLapAction} className="zq-lp-answer">
          <Hidden l={l} base={base} />
          <input type="hidden" name="lap_id" value={w.lapId} />
          {ask.kind === "check" && <input className="zq-input" name="said" maxLength={500} placeholder="Anything to add (optional)" aria-label="Anything to add" />}
          <div className="zq-lp-btns is-left">
            {ask.kind === "your_ai" ? (
              <>
                <CopyButton text={prompt} label="Copy prompt" className="zq-action zq-action-sm zq-action-primary" />
                {button("no", "End this lap")}
              </>
            ) : ask.kind === "unsure" ? (
              <>
                {button("yes", "It went through")}
                {button("no", "It didn’t, send it")}
              </>
            ) : (
              <>
                {button("yes", "Yes", true)}
                {ask.kind === "change" && button("always", "Yes, every lap")}
                {button("no", "No")}
              </>
            )}
          </div>
        </form>
      ) : (
        <p className="zq-lp-dim">Whoever set the schedule answers this.</p>
      )}
    </section>
  );
}

// An AI step that reads like it needs the person's own machine.
const NEEDS_THEM = /\b(browser|chrome|their computer|your computer|local file|signed in to)\b/i;
const START_LAP = 0.5;
const START_MONTH = 5;
const plain = (micros: number) => (micros / 1e6).toFixed(2);

export async function SchedulePage({ slug, scope }: { slug: string; scope: "account" | "workspace" }) {
  const { user, acct, base } = await loopScope(scope);
  const l = await getLoopBySlug(acct.organizationSlug, slug);
  if (!l || l.organizationId !== acct.organizationId) notFound();
  if (!(await loopRights(user.id, acct)).edit) redirect(`${base}/${slug}?error=no_access`);
  const s = l.schedule;

  // The MCP URLs it can run through: the loop's own workspace's first.
  const spaces = (await listUserWorkspaces(user.id)).filter((w) => w.organizationId === l.organizationId && w.wsRole !== "viewer");
  spaces.sort((a, b) => Number(b.workspaceId === l.workspaceId) - Number(a.workspaceId === l.workspaceId));
  const urls = (
    await Promise.all(
      spaces.map(async (w) => {
        const all = await listConnections(w.workspaceId);
        const ok = await Promise.all(all.map((c) => mayUseConnection(user.id, c.id, w.workspaceId)));
        return all.filter((_, i) => ok[i]).map((c) => ({ c, w }));
      }),
    )
  ).flat();
  const crumbs = <CrumbTrail items={[{ text: l.name, href: `${base}/${l.slug}` }, { text: "Schedule" }]} />;
  if (!urls.length) {
    return (
      <div className="zq-lp-col">
        {crumbs}
        <p className="zq-lp-none">A loop runs through one of your MCP URLs, and there is none in this account that you can use yet.</p>
      </div>
    );
  }
  const reach = await Promise.all(
    urls.map(async ({ c, w }) => {
      const who = await callerOfRun({ connectionId: c.id, workspaceId: w.workspaceId, userId: user.id, grantId: null, oauthClientId: null, reason: null, requestId: null, lapId: null });
      return "ctx" in who ? readiness(l.def, await reachableInstances(who.ctx)) : null;
    }),
  );
  // The one saved, else the first that reaches every app the loop needs.
  const start = Math.max(0, s ? urls.findIndex((u) => u.c.id === s.connectionId) : reach.findIndex((r) => r && !r.missing.length));
  const home = urls[start].w;
  const changes = new Map(reach.flatMap((r) => [...(r?.changes ?? [])]).filter(([k]) => !l.okChanges.includes(k)));

  const aiSteps = l.def.steps.filter((x) => x.type === "ai").map((x) => ({ id: x.id, title: x.title, left: s ? s.leave.includes(x.id) : NEEDS_THEM.test(x.instructions ?? "") }));
  const accounts = needsModel(l.def) ? await openRouterAccounts(home.workspaceId) : [];
  const credits = needsModel(l.def) && creditsOn(acct.organizationSlug);
  const list = accounts.length || credits ? await listModels(accounts[0]?.baseUrl ?? ADDRESS.openrouter()) : null;
  const short = list ? suggested(list) : [];
  const saved = modelOf(s ?? { modelInfo: null });
  if (saved && s?.payWith === "key" && !short.some((m) => m.id === saved.id)) short.unshift({ ...saved, created: 0 });
  const pay = [
    ...(credits ? [{ value: "credits", label: `Zeqqat credits (${dollars((await balanceOf(l.organizationId)).available)} left)` }] : []),
    ...accounts.map((a) => ({ value: a.id, label: `Your OpenRouter: ${a.name}` })),
  ];
  const startPay = s?.payWith === "credits" ? "credits" : s?.instanceId ?? "";

  return (
    <div className="zq-lp-col">
      {crumbs}
      <section className="zq-lp-box">
        <h2 className="zq-lp-h">Have Zeqqat run it</h2>
        <p>Zeqqat starts each lap itself, with your access and your policies. It never deletes anything, and asks you here before a change you haven’t allowed.</p>
        <ScheduleForm
          base={base}
          loopId={l.id}
          slug={l.slug}
          when={s ? whenOf(s) : whenIn(l.def.trigger.every) ?? { every: "day", days: [], at: "9:00" }}
          timeZone={s?.timeZone ?? null}
          through={urls.map(({ c, w }) => ({ value: `${c.id} ${w.workspaceId}`, label: spaces.length > 1 ? `${c.name} (${c.shortId}), ${w.workspaceName}` : `${c.name} (${c.shortId})` }))}
          startThrough={`${urls[start].c.id} ${home.workspaceId}`}
          aiSteps={aiSteps}
          alwaysAi={l.def.steps.some((x) => x.type === "check")}
          pay={pay}
          startPay={pay.some((x) => x.value === startPay) ? startPay : pay[0]?.value ?? ""}
          connectHref={`${wsBase(home.organizationSlug, home.workspaceSlug)}/apps/add?app=openrouter`}
          models={short.map((m) => ({ id: m.id, label: `${shortName(m)}, ${priceText(m)}` }))}
          more={(list ?? []).map((m) => m.id)}
          startModel={s?.payWith === "key" ? s.model ?? "" : short[0]?.id ?? ""}
          levels={LEVELS.flatMap((x) => {
            const m = list && levelModel(list, x.id);
            return m ? [{ id: x.id, label: `${x.label} (${shortName(m)}): ${lower(x.about)}` }] : [];
          })}
          startLevel={s?.payWith === "credits" ? s.model ?? "light" : "light"}
          lapLimit={s ? plain(s.lapLimit) : START_LAP.toFixed(2)}
          monthLimit={s ? plain(s.monthLimit) : START_MONTH.toFixed(2)}
          changes={[...changes].map(([key, text]) => ({ key, text }))}
        />
      </section>
    </div>
  );
}
