import Link from "next/link";
import type { AppCatalog } from "../../lib/ipages";

// Step 2 on the Dokploy pages, after connecting the AI.
export function AddDokploy() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Dokploy, open <b>Settings → Profile → API/CLI</b> and create an API key.
        </li>
        <li>
          In Zeqqat, open <b>Dokploy Instances</b> and click <b>Add an instance</b>. Paste your Dokploy&apos;s address and the key.
        </li>
        <li>Your connected AI reaches it right away. The key stays encrypted in Zeqqat and never reaches the AI.</li>
      </ol>
      <div className="ip-row">
        <Link href="/signup" className="ip-btn">
          Open Zeqqat
        </Link>
        <Link href="/i/docs/self-host" className="ip-link">
          Or self-host Zeqqat on your Dokploy →
        </Link>
      </div>
    </div>
  );
}

// Every Dokploy tool, counted by kind, with what an MCP URL allows by
// default. The numbers come from the bundled catalog.
export function KindTable({ c }: { c: AppCatalog }) {
  const rows: [string, number, string, boolean][] = [
    ["read", c.read, "Changes nothing in Dokploy", true],
    ["create", c.create, "Adds something new without changing what exists", true],
    ["edit", c.edit, "Changes settings, running state or credentials", true],
    ["delete", c.delete, "Removes something or destroys data Dokploy can't recover", false],
  ];
  return (
    <div className="bl-table">
      <table className="ip-table">
        <thead>
          <tr>
            <th scope="col">Kind</th>
            <th scope="col">Tools</th>
            <th scope="col">What it means</th>
            <th scope="col">Default</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, n, what, on]) => (
            <tr key={k}>
              <th scope="row">
                <span className={`ip-kind ip-kind-${k}`}>{k}</span>
              </th>
              <td>{n}</td>
              <td>{what}</td>
              <td className={on ? "ip-ok" : "ip-blocked"}>{on ? "On" : "Off"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td>{c.total}</td>
            <td colSpan={2}>From Dokploy {c.release}&apos;s API. Each MCP URL can turn kinds, or single tools, on and off.</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
