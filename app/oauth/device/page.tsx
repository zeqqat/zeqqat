import { ConsentButtons, SignInButtons, SwitchAccount } from "../../../components/ConsentControls";
import { PublicHeader } from "../../../components/PublicHeader";
import { approveCliLoginAction, denyCliLoginAction } from "../../../lib/actions/cli-device";
import { signInProviders } from "../../../lib/auth";
import { loginByUserCode, normalizeUserCode } from "../../../lib/cli-login";
import { getServerSession } from "../../../lib/session";
import { signInErrorText } from "../../../lib/sign-in-errors";
import { listUserWorkspaces } from "../../../lib/workspace";

// Where `zeqqat login` sends the person (lib/cli-login.ts): sign in, check
// the code matches the terminal, pick the workspace, approve.

export const metadata = { title: "Sign in the Zeqqat CLI", robots: { index: false, follow: false } };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="zq">
      <PublicHeader />
      <div className="zq-auth-wrap">
        <div className="zq-card zq-consent">
          <div className="zq-requester">
            <span className="zq-requester-mark" aria-hidden="true" style={{ fontFamily: "var(--mono, monospace)", fontWeight: 600 }}>
              &gt;_
            </span>
            <span className="zq-requester-arrow" aria-hidden="true">
              →
            </span>
            <span className="zq-logo" aria-hidden="true">
              Z
            </span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function CodeForm({ error }: { error?: string }) {
  return (
    <Shell>
      <h1 className="zq-card-h">Sign in the Zeqqat CLI</h1>
      <p className="zq-consent-sub">Type the code your terminal shows after <code>zeqqat login</code>.</p>
      <form method="get" action="/oauth/device">
        <input
          name="code"
          className="zq-input"
          placeholder="ABCD-EFGH"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          style={{ width: "100%", fontFamily: "var(--mono, monospace)", letterSpacing: "0.1em", textAlign: "center", fontSize: 18 }}
        />
        {error && <p className="zq-consent-error">{error}</p>}
        <button type="submit" className="zq-action zq-action-primary" style={{ width: "100%", marginTop: 12 }}>
          Continue
        </button>
      </form>
    </Shell>
  );
}

export default async function DevicePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const get = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);

  if (get("done") === "approved") {
    return (
      <Shell>
        <h1 className="zq-card-h">Your computer is signed in</h1>
        <p className="zq-consent-sub">Go back to your terminal. Run <code>zeqqat start</code> to connect its MCP servers.</p>
      </Shell>
    );
  }
  if (get("done") === "denied") {
    return (
      <Shell>
        <h1 className="zq-card-h">Sign-in cancelled</h1>
        <p className="zq-consent-sub">Nothing was connected. You can close this page.</p>
      </Shell>
    );
  }

  const raw = get("code");
  const errors: Record<string, string> = {
    code: "That doesn't look like a code. It has 8 letters and numbers, like ABCD-EFGH.",
    expired: "That code has run out or was already used. Run zeqqat login again.",
    workspace: "Pick a workspace in an account you own.",
  };
  const code = raw ? normalizeUserCode(raw) : null;
  if (!code) return <CodeForm error={raw ? errors.code : get("error") ? errors[get("error")!] : undefined} />;
  const login = await loginByUserCode(code);
  if (!login || login.status !== "pending") return <CodeForm error={errors.expired} />;

  const here = `/oauth/device?code=${encodeURIComponent(code)}`;
  const session = await getServerSession();
  if (!session?.user) {
    return (
      <Shell>
        <h1 className="zq-card-h">Sign in the Zeqqat CLI</h1>
        <p className="zq-consent-sub">Sign in to connect {login.deviceName} to Zeqqat.</p>
        <SignInButtons providers={signInProviders} callbackURL={here} error={signInErrorText(get("error"))} />
      </Shell>
    );
  }

  const owned = (await listUserWorkspaces(session.user.id)).filter((w) => w.orgRole === "owner");
  return (
    <Shell>
      <h1 className="zq-card-h">Connect {login.deviceName} to Zeqqat</h1>
      <p className="zq-consent-sub">Check that your terminal shows this code:</p>
      <p style={{ fontFamily: "var(--mono, monospace)", fontSize: 24, letterSpacing: "0.12em", textAlign: "center", margin: "8px 0 16px" }}>{code}</p>
      <p className="zq-consent-sub">
        The MCP servers you start with <code>zeqqat start</code> on this computer become apps in the workspace you pick. Agents reach them only through
        that workspace&apos;s MCP URLs, within their policies, and every call is logged. Tools that run code are off until you turn them on.
      </p>
      {owned.length === 0 ? (
        <p className="zq-consent-error">You don&apos;t own an account with a workspace yet. Make one in Zeqqat first.</p>
      ) : (
        <form action={approveCliLoginAction}>
          <input type="hidden" name="code" value={code} />
          <div className="zq-consent-choices">
            {owned.map((w, i) => (
              <label key={w.workspaceId} className="zq-consent-choice">
                <input type="radio" name="workspace_id" value={w.workspaceId} defaultChecked={i === 0} />
                <span>
                  <b>{w.workspaceName}</b> <span className="zq-consent-ws">in @{w.organizationSlug}</span>
                </span>
              </label>
            ))}
          </div>
          {get("error") === "workspace" && <p className="zq-consent-error">{errors.workspace}</p>}
          <ConsentButtons denyAction={denyCliLoginAction} />
        </form>
      )}
      <p className="zq-consent-who">
        Signed in as {session.user.email || session.user.name} · <SwitchAccount />
      </p>
    </Shell>
  );
}
