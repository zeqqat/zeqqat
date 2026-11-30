// Trims and cuts what a tool call hands back to the agent.
//
// Some Dokploy reads are huge for the little an agent needs from them:
// application.one carries the whole deploy history, compose.templates every
// template's full body. trimResult keeps the useful part and says what it
// left out and which tool fetches the rest. cutText is the last guard: any
// text past MAX_TEXT_CHARS is cut, and the cut is always said out loud,
// naming a tool that pages when there is one.
//
// The call log keeps the full, untrimmed response.

export const MAX_TEXT_CHARS = 8000;
export const KEEP_NEWEST = 3;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

// Dokploy tools whose list has a paged twin (limit and offset).
const PAGED: Record<string, string> = {
  "project.all": "project.search",
  "environment.byProjectId": "environment.search",
};
const SEARCHABLE = new Set(["project", "environment", "application", "compose", "postgres", "mysql", "mariadb", "mongo", "redis"]);

export function pagedTool(toolName: string): string | undefined {
  if (PAGED[toolName]) return PAGED[toolName];
  const [group, op] = toolName.split(".");
  if (op === "all" && SEARCHABLE.has(group)) return `${group}.search`;
  return undefined;
}

const fmt = (n: number) => n.toLocaleString("en-US");

// Cuts text to `max` characters. Says where it was cut and how to get the
// rest. `head` (notes about handles, trims) is never cut.
export function cutText(head: string, body: string, toolName: string, max = MAX_TEXT_CHARS): string {
  if (body.length <= max) return head + body;
  const paged = pagedTool(toolName);
  const how = paged
    ? `Use ${paged} with limit and offset for the rest.`
    : `Ask for less: a narrower tool or inputs (zeqqat_search), or read one item at a time.`;
  return `${head}${body.slice(0, max)}\n\n[Cut at ${fmt(max)} of ${fmt(body.length)} characters. ${how}]`;
}

function newestFirst(list: unknown[]): unknown[] {
  const time = (d: unknown) => (isObj(d) && typeof d.createdAt === "string" ? Date.parse(d.createdAt) || 0 : 0);
  return [...list].sort((a, b) => time(b) - time(a));
}

// project.all minus what an agent rarely needs: empty service lists, ids
// of the organization, tags. Each service keeps what finding it takes.
const SERVICE_KEYS: Record<string, string> = {
  applications: "applicationId", compose: "composeId", postgres: "postgresId", mysql: "mysqlId",
  mariadb: "mariadbId", mongo: "mongoId", redis: "redisId", libsql: "libsqlId",
};
function slimProject(p: unknown): unknown {
  if (!isObj(p)) return p;
  const envs = Array.isArray(p.environments) ? p.environments : [];
  return {
    projectId: p.projectId,
    name: p.name,
    ...(p.description ? { description: p.description } : {}),
    environments: envs.map((e) => {
      if (!isObj(e)) return e;
      const services: Json[] = [];
      for (const [list, idKey] of Object.entries(SERVICE_KEYS)) {
        for (const svc of Array.isArray(e[list]) ? e[list] : []) {
          if (!isObj(svc)) continue;
          const status = svc.applicationStatus ?? svc.composeStatus;
          services.push({ type: list === "applications" ? "application" : list, name: svc.name, id: svc[idKey], ...(status ? { status } : {}) });
        }
      }
      return { name: e.name, environmentId: e.environmentId, services };
    }),
  };
}

const DATABASES = new Set(["postgres", "mysql", "mariadb", "mongo", "redis", "libsql"]);

// Returns the (possibly) smaller data and one note per trim.
export function trimResult(integration: string, toolName: string, data: unknown): { data: unknown; notes: string[] } {
  const notes: string[] = [];
  if (integration !== "@zeqqat/dokploy") return { data, notes };
  const [group, op] = toolName.split(".");

  if ((toolName === "application.one" || toolName === "compose.one") && isObj(data) && Array.isArray(data.deployments)) {
    const all = data.deployments;
    if (all.length > KEEP_NEWEST) {
      const idKey = group === "application" ? "applicationId" : "composeId";
      const id = typeof data[idKey] === "string" ? data[idKey] : "<id>";
      notes.push(
        `Kept the ${KEEP_NEWEST} newest of ${all.length} deployments. For all of them: deployment.allByType with type "${group}" and id "${id}".`,
      );
      return { data: { ...data, deployments: newestFirst(all).slice(0, KEEP_NEWEST) }, notes };
    }
    return { data, notes };
  }

  if (op === "one" && DATABASES.has(group) && isObj(data) && Array.isArray(data.backups)) {
    let cut = 0;
    const backups = data.backups.map((b) => {
      if (!isObj(b) || !Array.isArray(b.deployments) || b.deployments.length <= KEEP_NEWEST) return b;
      cut++;
      const id = typeof b.backupId === "string" ? b.backupId : "<backupId>";
      notes.push(
        `Backup ${id}: kept the ${KEEP_NEWEST} newest of ${b.deployments.length} runs. For all of them: deployment.allByType with type "backup" and id "${id}".`,
      );
      return { ...b, deployments: newestFirst(b.deployments).slice(0, KEEP_NEWEST) };
    });
    return cut ? { data: { ...data, backups }, notes } : { data, notes };
  }

  if (toolName === "project.all" && Array.isArray(data)) {
    notes.push(`Each project shows its environments and their services (type, name, id, status) only. For a project's full details: project.one with projectId.`);
    return { data: data.map(slimProject), notes };
  }

  if (toolName === "compose.templates" && Array.isArray(data)) {
    notes.push(`Each template shows only id, name and tags.`);
    const slim = data.map((t) => (isObj(t) ? { id: t.id, name: t.name, tags: t.tags } : t));
    return { data: slim, notes };
  }

  return { data, notes };
}
