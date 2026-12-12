// The landing page's four benefits, one row each: the words on one side,
// a small picture of the thing on the other. Each picture is built from the
// app's own pieces (logos, kind pills, activity rows, avatars), so it shows
// what the product really looks like.

/* eslint-disable @next/next/no-img-element */

function ConnectPic() {
  return (
    <div className="bn-pic bn-connect" aria-hidden="true">
      <div className="bn-ais">
        {["claude", "chatgpt", "cursor", "gemini"].map((k) => (
          <span key={k} className="bn-tile">
            <img src={`/logos/${k}.svg`} alt="" />
          </span>
        ))}
      </div>
      <svg className="bn-lines" viewBox="0 0 60 120" preserveAspectRatio="none">
        {[15, 45, 75, 105].map((y) => (
          <path key={y} d={`M0 ${y} C 30 ${y}, 30 60, 60 60`} />
        ))}
      </svg>
      <span className="bn-z">
        <img src="/zeqqat-square.svg" alt="" />
        <span className="bn-url">zeqqat.com/mcp</span>
      </span>
      <span className="bn-wire" />
      <span className="bn-tile bn-tile-lg">
        <img src="/logos/dokploy-dark.svg" alt="" />
      </span>
    </div>
  );
}

const RULES = [
  { kind: "read", on: true },
  { kind: "create", on: true },
  { kind: "edit", on: true },
  { kind: "delete", on: false },
];

function RulesPic() {
  return (
    <div className="bn-pic bn-rules" aria-hidden="true">
      <p className="bn-cap">deployment · policy</p>
      {RULES.map((r) => (
        <div key={r.kind} className="bn-rule">
          <span className={`ip-kind ip-kind-${r.kind}`}>{r.kind}</span>
          <span className="bn-toggle" data-on={r.on || undefined} />
        </div>
      ))}
    </div>
  );
}

const CALLS = [
  { who: "MD", tool: "application.deploy", ok: true, ms: "412 ms" },
  { who: "AK", tool: "application.readLogs", ok: true, ms: "238 ms" },
  { who: "MD", tool: "postgres.remove", ok: false, ms: "" },
];

function CallsPic() {
  return (
    <div className="bn-pic bn-calls" aria-hidden="true">
      <p className="bn-cap">Activity</p>
      {CALLS.map((c, i) => (
        <div key={i} className="bn-call">
          <span className="bn-av bn-av-sm">{c.who}</span>
          <span className="bn-call-main">
            <code>{c.tool}</code>
            <small>via Claude</small>
          </span>
          {c.ok ? <span className="bn-ok">OK</span> : <span className="bn-no">blocked</span>}
        </div>
      ))}
    </div>
  );
}

const TEAM = ["MD", "AK", "JN", "SL", "RW"];

function TeamPic() {
  return (
    <div className="bn-pic bn-team" aria-hidden="true">
      <div className="bn-stack">
        {TEAM.map((t, i) => (
          <span key={t} className="bn-av" data-c={i}>
            {t}
          </span>
        ))}
        <span className="bn-av bn-more">+3</span>
      </div>
      <span className="bn-invite">+ Invite</span>
    </div>
  );
}

const ITEMS = [
  {
    title: "Connect once",
    text: "Your AI connects to one address and signs in with OAuth. Your app keys never sit in its config. They stay encrypted in Zeqqat.",
    pic: <ConnectPic />,
  },
  {
    title: "You set the rules",
    text: "Choose what each MCP URL can read, create, edit or delete. Deletes are off until you allow them.",
    pic: <RulesPic />,
  },
  {
    title: "See every call",
    text: "Every call is logged with who made it, through which AI, and why. Secrets reach your apps without the AI seeing them.",
    pic: <CallsPic />,
  },
  {
    title: "Work as a team",
    text: "Invite your team. Give each person a role and the MCP URLs they may use, and see who did what.",
    pic: <TeamPic />,
  },
];

export function Benefits() {
  return (
    <div className="bn">
      {ITEMS.map((it) => (
        <div key={it.title} className="bn-row">
          <div className="bn-text">
            <h3>{it.title}</h3>
            <p>{it.text}</p>
          </div>
          {it.pic}
        </div>
      ))}
    </div>
  );
}
