import { getConnectionPolicy, intersect, NONE, ROLE_CAP, type CallerRole, type Perm } from "./connections";

// What an agent signed in through an MCP URL may do, in one line for the
// consent pages: the most it allows on any of its instances, narrowed by
// the person's role, e.g. "View, create, edit. No delete." Null when the
// URL reaches no app yet.
export async function accessLine(connectionId: string, workspaceId: string, role: CallerRole): Promise<string | null> {
  const policy = (await getConnectionPolicy(connectionId, workspaceId)).filter((p) => p.enabled);
  if (policy.length === 0) return null;
  return describe(union(policy.map((p) => intersect(p.perm, ROLE_CAP[role]))));
}

function describe(p: Perm): string {
  const can = [p.read && "view", p.create && "create", p.edit && "edit", p.delete && "delete"].filter(Boolean) as string[];
  if (can.length === 0) return "None yet.";
  const list = can.join(", ");
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}.${p.delete ? "" : " No delete."}`;
}

function union(perms: Perm[]): Perm {
  return perms.reduce(
    (a, b) => ({ read: a.read || b.read, create: a.create || b.create, edit: a.edit || b.edit, delete: a.delete || b.delete }),
    NONE,
  );
}
