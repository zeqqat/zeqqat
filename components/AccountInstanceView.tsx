"use client";

import { useState } from "react";
import { disconnectInstanceAction, setInstanceWorkspaceAction } from "../lib/actions/instances";
import { AccountRow, SignedInAgain } from "./ConnectedAccount";
import { InstanceCardView, type InstanceCard } from "./InstanceCards";
import { ManageRow } from "./McpUrlPage";
import { ReplaceKeyForm } from "./ReplaceKeyForm";
import { SignInRow } from "./SignInRow";
import type { SignInView } from "../lib/sign-in-again";
import type { Period } from "./McpUrls";

type Ws = { id: string; name: string; on: boolean; urls: number };
// The key's summary (prefix and last 4, never more) and, once deleted,
// when and for which self-hosted Zeqqat: kept as a log.
export type KeyRow = { start: string; end: string; deletedOn: string | null; deletedFor: string | null };

// An instance at the account level (app/[org]/(account)/apps/
// [id]): the list's card, then Workspaces (which of the account's
// workspaces may use it, one toggle each) and Manage.
export function AccountInstanceView({
  card,
  tab: initialTab,
  canEdit,
  error,
  workspaces,
  keyRow,
  signIn,
  signInResult,
}: {
  card: InstanceCard;
  tab: "workspaces" | "manage";
  canEdit: boolean;
  error: string | null;
  workspaces: Ws[];
  keyRow: KeyRow;
  // Set for an app connected by signing in instead of a key.
  signIn: SignInView | null;
  signInResult?: string;
}) {
  const [period, setPeriod] = useState<Period>("week");
  const [tab, setTab] = useState(initialTab);
  const tabs: [typeof tab, string][] = [
    ["workspaces", "Workspaces"],
    ["manage", "Manage"],
  ];
  return (
    <div className="zq-mu-page">
      <div className="zq-di-list zq-ip-one">
        <InstanceCardView c={card} period={period} onPeriod={setPeriod} linked={false} />
      </div>
      <div className="zq-mu-detail">
        <nav className="zq-mu-tabs" aria-label="Instance">
          {tabs.map(([t, label]) => (
            <a
              key={t}
              href={`?tab=${t}`}
              className={`zq-mu-tab${tab === t ? " is-on" : ""}`}
              aria-current={tab === t ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                setTab(t);
                window.history.replaceState(null, "", `?tab=${t}`);
              }}
            >
              {label}
              {t === "manage" && card.status === "signed_out" && <span className="zq-pl-dot" aria-label="Needs a new sign-in" />}
            </a>
          ))}
        </nav>
        {tab === "workspaces" ? (
          <div className="zq-mu-panel">
            {workspaces.map((w) => (
              <form key={w.id} action={setInstanceWorkspaceAction} className="zq-mu-mrow">
                <input type="hidden" name="instance_id" value={card.id} />
                <input type="hidden" name="workspace_id" value={w.id} />
                <input type="hidden" name="on" value={w.on ? "off" : "on"} />
                <div className="zq-mu-mrow-h">
                  <span className="zq-acc-ws" aria-hidden="true">
                    {w.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="zq-mu-mrow-t">
                    <b>{w.name}</b>
                    <small>{w.on ? (w.urls ? `${w.urls} MCP URL${w.urls === 1 ? "" : "s"} in it` : "No MCP URL in it yet") : "Can’t use it"}</small>
                  </span>
                  <button
                    type="submit"
                    className="zq-toggle"
                    aria-pressed={w.on}
                    aria-label={`${w.name} can use ${card.name}`}
                    disabled={!canEdit}
                    title={canEdit ? undefined : "Only the account’s owners decide this"}
                  />
                </div>
              </form>
            ))}
          </div>
        ) : (
          <div className="zq-mu-panel">
            {signInResult === "again" && (
              <div className="zq-ok-box" role="status" style={{ margin: 14 }}>
                <span className="ic" aria-hidden="true">
                  ✓
                </span>
                <span>
                  <SignedInAgain account={card.account} />
                </span>
              </div>
            )}
            {signIn && (
              <SignInRow
                instanceId={card.id}
                base="account"
                label={signIn.with}
                as={card.account?.keyOnly ? undefined : (card.account?.name ?? signIn.as)}
                ended={card.status === "signed_out"}
                canEdit={canEdit}
                result={signInResult}
              />
            )}
            {(!signIn || signIn.takesKey) && (
            <div className="zq-mu-mrow">
              <div className="zq-mu-mrow-h" style={{ flexWrap: "wrap" }}>
                <span className="zq-mu-mrow-t" style={{ flex: "1 1 0", minWidth: 0 }}>
                  <b>{card.appName} API key</b>
                  <small>
                    {signIn ? (
                      "None. It uses the sign-in"
                    ) : (
                      <code>
                        {keyRow.start}••••{keyRow.end}
                      </code>
                    )}
                    {keyRow.deletedOn
                      ? ` · Deleted from your Dokploy on ${keyRow.deletedOn}${keyRow.deletedFor ? `, when you moved to ${keyRow.deletedFor}` : ""}`
                      : null}
                  </small>
                </span>
                {canEdit && <ReplaceKeyForm instanceId={card.id} base="account" label={signIn ? "Use a key" : undefined} />}
              </div>
            </div>
            )}
            {!signIn && <AccountRow appName={card.appName} account={card.account} />}
            <div className="zq-mu-mrow">
              <div className="zq-mu-mrow-h">
                <span className="zq-mu-mrow-t">
                  <b>{card.appName} URL</b>
                  <small>{card.host}</small>
                </span>
              </div>
            </div>
            {canEdit && (
              <ManageRow
                title="Disconnect"
                value="Ends Zeqqat's access and deletes the key, for every workspace. Everything it was used for stays in Activity"
                button="Disconnect"
                submit={`Disconnect ${card.name}`}
                formId="ai-remove"
                danger
                open={error === "confirm"}
              >
                <form action={disconnectInstanceAction} id="ai-remove">
                  <input type="hidden" name="instance_id" value={card.id} />
                  <input type="hidden" name="base" value="account" />
                  <input className="zq-input" name="confirm" placeholder={`Type ${card.name} to confirm`} autoComplete="off" aria-label={`Type ${card.name} to confirm`} />
                  {error === "confirm" && <p className="zq-form-err">Type {card.name} to confirm.</p>}
                </form>
              </ManageRow>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
