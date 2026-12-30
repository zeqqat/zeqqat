"use client";

import type { AppTag } from "../lib/app-presets";
import { NoAppMatches, useAppFind } from "./AppFind";
import { IntegrationMark } from "./Marks";

export type AddRow = { slug: string; name: string; logo: string | null; how: string };

// The apps that can be connected, with search and tags over them
// (components/AddApp.tsx). `after` is what isn't an app of the list (adding
// one from a link): it stays whatever the search finds.
export function AddAppList({ rows, page, startQ, startTags, after }: { rows: AddRow[]; page: string; startQ: string; startTags: AppTag[]; after: React.ReactNode }) {
  const { shown, clear, bar } = useAppFind(rows, startQ, startTags);
  return (
    <>
      {rows.length > 1 && bar}
      {rows.length > 0 && shown.length === 0 && <NoAppMatches onClear={clear} />}
      <div className="zq-add-list">
        {shown.map((a) => (
          <a key={a.slug} className="zq-add-row" href={`${page}?app=${encodeURIComponent(a.slug)}`}>
            <IntegrationMark slug={a.slug} name={a.name} logo={a.logo} size={24} />
            <span className="t">
              <b>{a.name}</b>
              <small>{a.how}</small>
            </span>
          </a>
        ))}
        {after}
      </div>
    </>
  );
}
