import { IntegrationMark } from "./Marks";

function ServerMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <rect x="3" y="4" width="18" height="7" rx="2" />
      <rect x="3" y="13" width="18" height="7" rx="2" />
      <path d="M7 7.5h.01M7 16.5h.01" />
    </svg>
  );
}

// Where to run your own Zeqqat (app/[org]/(account)/self-host).
export function SelfHostChoice({ dokployHref, hasDokploy }: { dokployHref: string; hasDokploy: boolean }) {
  const ways = [
    { slug: "docker", name: "Your own server", logo: null, how: "Just Docker, no platform needed", href: "/i/docs/self-host#docker" },
    { slug: "coolify", name: "Coolify", logo: "/logos/coolify-app.svg", how: "Paste one file", href: "/i/docs/self-host-coolify" },
    { slug: "dokploy", name: "Dokploy", logo: null, how: hasDokploy ? "One click, with your account already on it" : "Connect it, then install with one click", href: dokployHref },
  ];
  return (
    <div className="zq-add">
      <h1 className="zq-h">
        Run your own Zeqqat<span className="dot">.</span>
      </h1>
      <p className="zq-sub">Free and open source. Your keys stay on your server.</p>
      <div className="zq-add-list" style={{ marginTop: 20 }}>
        {ways.map((w) => (
          <a key={w.slug} className="zq-add-row" href={w.href}>
            {w.slug === "docker" ? <ServerMark /> : <IntegrationMark slug={w.slug} name={w.name} logo={w.logo} size={24} />}
            <span className="t">
              <b>{w.name}</b>
              <small>{w.how}</small>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
