import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CodeConsentButtons, SignInButtons, SwitchAccount } from "../../../components/ConsentControls";
import { CopyButton } from "../../../components/CopyButton";
import { PublicHeader } from "../../../components/PublicHeader";
import { RememberAiClient } from "../../../components/SignupBeacon";
import { accessLine } from "../../../lib/access-line";
import { allowAgentAction, denyAgentAction } from "../../../lib/actions/agent-signup";
import { requestByLink } from "../../../lib/agent-signup";
import { signInProviders } from "../../../lib/auth";
import { edition } from "../../../lib/edition";
import { usableConnections } from "../../../lib/fixed-mcp";
import { hasNoUsers } from "../../../lib/password-auth";
import { clientIp, rateLimit } from "../../../lib/rate-limit";
import { awaitingClaim } from "../../../lib/seed-claim";
import { getServerSession } from "../../../lib/session";
import { signInErrorText } from "../../../lib/sign-in-errors";
import { homePathFor, workspaceRoleFor } from "../../../lib/workspace";

// The link an AI gives the person it signs up (lib/agent-signup.ts): sign
// in or sign up, type the code from the chat, see what it may do, allow.
// Often opened on a phone while the AI runs on a computer.

export const metadata = { title: "Connect your AI", robots: { index: false, follow: false } };

const CARRY_ON = "I allowed it on Zeqqat. Carry on.";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="zq">
      <PublicHeader />
      <div className="zq-auth-wrap">
        <main className="zq-card zq-consent">
          {/* No agent logo: which AI this is, is only its own word. */}
          <div className="zq-requester">
            <span className="zq-requester-mark" aria-hidden="true" style={{ fontWeight: 600 }}>
              AI
            </span>
            <span className="zq-requester-arrow" aria-hidden="true">
              →
            </span>
            <span className="zq-logo" aria-hidden="true">
              Z
            </span>
          </div>
          <h1 className="zq-card-h">{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}

const ERRORS: Record<string, string> = {
  code: "That code isn't right. Check it in your AI's chat and try again.",
  url: "Pick an MCP URL you can use.",
  slow: "Too many tries. Wait a few minutes, then try again.",
};

export default async function AgentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const get = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const session = await getServerSession();

  if (get("done") === "approved") {
    return (
      <Shell title="Your AI is connected">
        <p className="zq-consent-sub">Go back to your AI. If it doesn&apos;t carry on by itself, tell it:</p>
        <div className="zq-cbox zq-consent-say">
          <div className="zq-cbox-row">
            <code>{CARRY_ON}</code>
            <CopyButton text={CARRY_ON} />
          </div>
        </div>
        {session?.user && (
          <p className="zq-consent-who">
            <Link className="zq-textlink" href={await homePathFor(session.user.id)}>
              Go to your dashboard
            </Link>
          </p>
        )}
      </Shell>
    );
  }
  if (get("done") === "denied") {
    return (
      <Shell title="Not connected">
        <p className="zq-consent-sub">Your AI got no access. You can close this page.</p>
      </Shell>
    );
  }

  if (!(await rateLimit(`agent-page:${clientIp(await headers())}`, 60, 60_000))) {
    return (
      <Shell title="Too many requests">
        <p className="zq-consent-sub">Try again in a minute.</p>
      </Shell>
    );
  }

  const token = get("request");
  const found = await requestByLink(token);
  if (!found || found.state !== "open") {
    return (
      <Shell title="This link has run out">
        <p className="zq-consent-sub">Links work once, for 10 minutes. Ask your AI for a new link and code.</p>
      </Shell>
    );
  }
  const { row } = found;
  const here = `/oauth/agent?request=${encodeURIComponent(token!)}`;

  if (!session?.user) {
    // A self-hosted Zeqqat nobody owns yet: its first account is made on the
    // sign-in page, which has the form for it, then back here.
    if (edition() !== "cloud" && ((await hasNoUsers()) || (await awaitingClaim()))) redirect(`/signin?next=${encodeURIComponent(here)}`);
    const cloud = edition() === "cloud";
    return (
      <Shell title="Connect your AI to Zeqqat">
        <RememberAiClient host={row.clientName} />
        <p className="zq-consent-sub">
          Sign in as <b className="zq-consent-mail">{row.email}</b>.{cloud && " New here? This makes your account."}
        </p>
        <SignInButtons providers={signInProviders} callbackURL={here} email={row.email} error={signInErrorText(get("error"))} />
        {cloud && (
          <p className="zq-signin-legal">
            By continuing you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy policy</a>.
          </p>
        )}
      </Shell>
    );
  }

  const me = session.user.email.toLowerCase();
  if (me !== row.email) {
    const say = `My Zeqqat email is ${me}. Start again with that one.`;
    return (
      <Shell title="This is for another account">
        <p className="zq-consent-sub">
          Your AI asked for <b className="zq-consent-mail">{row.email}</b>. You&apos;re signed in as <b className="zq-consent-mail">{me}</b>.
        </p>
        <p className="zq-consent-sub">Switch account, or tell your AI:</p>
        <div className="zq-cbox zq-consent-say">
          <div className="zq-cbox-row">
            <code>{say}</code>
            <CopyButton text={say} />
          </div>
        </div>
        <p className="zq-consent-who">
          <SwitchAccount />
        </p>
      </Shell>
    );
  }

  const choices = await Promise.all(
    (await usableConnections(session.user.id)).map(async (c) => {
      const role = await workspaceRoleFor(session.user.id, c.workspaceId);
      return { ...c, access: role ? await accessLine(c.id, c.workspaceId, role) : null };
    }),
  );
  const error = get("error");
  return (
    <Shell title="Connect your AI to Zeqqat">
      <p className="zq-consent-sub">
        It calls itself <b>{row.clientName}</b>. Zeqqat can&apos;t check that name.
      </p>
      <form action={allowAgentAction}>
        <input type="hidden" name="request" value={token} />
        <label className="zq-field-l zq-consent-codel" htmlFor="zq-agent-code">
          Type the code from your AI&apos;s chat
        </label>
        <input
          id="zq-agent-code"
          name="code"
          className="zq-input zq-consent-code"
          placeholder="ABCD-EFGH"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={20}
          required
          autoFocus
        />
        {error && ERRORS[error] && (
          <p className="zq-consent-error" role="alert">
            {ERRORS[error]}
          </p>
        )}
        {choices.length === 0 ? (
          <p className="zq-consent-sub">It can use the apps you add to Zeqqat next, inside the rules you set. Deletes start off.</p>
        ) : (
          <>
            <p className="zq-consent-sub">{choices.length === 1 ? "It can only reach this MCP URL:" : "Which MCP URL should it use?"}</p>
            <div className="zq-consent-choices">
              {choices.map((c, i) => (
                <label key={c.id} className="zq-consent-choice">
                  <input type="radio" name="connection_id" value={c.id} defaultChecked={i === 0} />
                  <span>
                    <b>{c.name}</b> <span className="zq-consent-ws">in {c.workspaceName}</span>
                    <span className="zq-consent-url">{c.url}</span>
                    <span className="zq-consent-may">{c.access ?? "No apps yet."}</span>
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
        <p className="zq-consent-sub">Every call is logged. You can disconnect it any time.</p>
        <p className="zq-consent-warn">Didn&apos;t ask an AI to do this? Press Cancel, even if someone sent you the code.</p>
        <CodeConsentButtons denyAction={denyAgentAction} />
      </form>
      <p className="zq-consent-who">
        Signed in as {session.user.email} · <SwitchAccount />
      </p>
    </Shell>
  );
}
