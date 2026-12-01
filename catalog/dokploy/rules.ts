// Zeqqat's custom logic for Dokploy (@zeqqat/dokploy). Everything Zeqqat
// does on top of Dokploy's own API lives here, so it can be read in one
// place. The engine that runs it is lib/integration-rules.ts; another
// integration gets its own catalog/<slug>/rules.ts in the same shape.
//
// - trim: big reads cut down to what an agent needs, saying what was left
//   out and which tool has the rest.
// - explain: notes above a result (what Dokploy's status words mean).
// - pagedTool: the paged twin of a list, named when a long result is cut.
// - explainError: Dokploy errors in plain words, with what to do next.

import type { IntegrationRules, Trimmed } from "../../lib/integration-rules";

export const KEEP_NEWEST = 3;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

// ---------- paged lists ----------

// Lists whose paged twin (limit and offset) has another name.
const PAGED: Record<string, string> = {
  "project.all": "project.search",
  "environment.byProjectId": "environment.search",
};
const SEARCHABLE = new Set(["project", "environment", "application", "compose", "postgres", "mysql", "mariadb", "mongo", "redis"]);

export function pagedTool(tool: string): string | undefined {
  if (PAGED[tool]) return PAGED[tool];
  const [group, op] = tool.split(".");
  if (op === "all" && SEARCHABLE.has(group)) return `${group}.search`;
  return undefined;
}

// ---------- status words ----------

// Dokploy's applicationStatus and composeStatus describe the last deploy,
// not whether the app is up: "running" means a deploy is in progress.
// project.all shows these plain words instead; elsewhere a note says what
// Dokploy's own words mean.
export const STATUS_WORDS: Record<string, string> = {
  idle: "not deployed",
  running: "deploying",
  done: "deployed",
  error: "deploy failed",
};
const STATUS_NOTE =
  `Dokploy's status words are about the last deploy, not whether the app is up: done = deployed, running = a deploy is in progress, idle = never deployed (or stopped), error = the last deploy failed.`;

function hasStatusField(v: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  if (Array.isArray(v)) return v.slice(0, 50).some((x) => hasStatusField(x, depth + 1));
  if (!isObj(v)) return false;
  if (typeof v.applicationStatus === "string" || typeof v.composeStatus === "string") return true;
  return Object.values(v).some((x) => hasStatusField(x, depth + 1));
}

// ---------- trims ----------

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
          const raw = svc.applicationStatus ?? svc.composeStatus;
          const status = typeof raw === "string" ? (STATUS_WORDS[raw] ?? raw) : undefined;
          services.push({ type: list === "applications" ? "application" : list, name: svc.name, id: svc[idKey], ...(status ? { status } : {}) });
        }
      }
      return { name: e.name, environmentId: e.environmentId, services };
    }),
  };
}

const DATABASES = new Set(["postgres", "mysql", "mariadb", "mongo", "redis", "libsql"]);

function trim(tool: string, data: unknown): Trimmed | null {
  const [group, op] = tool.split(".");

  if ((tool === "application.one" || tool === "compose.one") && isObj(data) && Array.isArray(data.deployments)) {
    const all = data.deployments;
    if (all.length <= KEEP_NEWEST) return null;
    const idKey = group === "application" ? "applicationId" : "composeId";
    const id = typeof data[idKey] === "string" ? data[idKey] : "<id>";
    return {
      data: { ...data, deployments: newestFirst(all).slice(0, KEEP_NEWEST) },
      notes: [`Kept the ${KEEP_NEWEST} newest of ${all.length} deployments. For all of them: deployment.allByType with type "${group}" and id "${id}".`],
    };
  }

  if (op === "one" && DATABASES.has(group) && isObj(data) && Array.isArray(data.backups)) {
    const notes: string[] = [];
    const backups = data.backups.map((b) => {
      if (!isObj(b) || !Array.isArray(b.deployments) || b.deployments.length <= KEEP_NEWEST) return b;
      const id = typeof b.backupId === "string" ? b.backupId : "<backupId>";
      notes.push(`Backup ${id}: kept the ${KEEP_NEWEST} newest of ${b.deployments.length} runs. For all of them: deployment.allByType with type "backup" and id "${id}".`);
      return { ...b, deployments: newestFirst(b.deployments).slice(0, KEEP_NEWEST) };
    });
    return notes.length ? { data: { ...data, backups }, notes } : null;
  }

  if (tool === "project.all" && Array.isArray(data)) {
    return {
      data: data.map(slimProject),
      notes: [
        `Each project shows its environments and their services (type, name, id, status) only. For a project's full details: project.one with projectId.`,
        `Status is about the last deploy: deployed, deploying (in progress), not deployed (never deployed or stopped), deploy failed. Databases have no status here because Dokploy leaves it out of this list for owners and admins; postgres.one (or mysql.one, ...) has it.`,
      ],
    };
  }

  if (tool === "compose.templates" && Array.isArray(data)) {
    return {
      data: data.map((t) => (isObj(t) ? { id: t.id, name: t.name, tags: t.tags } : t)),
      notes: [`Each template shows only id, name and tags.`],
    };
  }

  return null;
}

// project.all already speaks plain words; any other result that carries
// Dokploy's status fields gets the note.
function explain(tool: string, data: unknown): string[] {
  if (tool === "project.all") return [];
  return hasStatusField(data) ? [STATUS_NOTE] : [];
}

// ---------- errors ----------

function errorMessage(body: unknown): string {
  if (isObj(body) && typeof body.message === "string") return body.message;
  return typeof body === "string" ? body : "";
}

function explainError(tool: string, _status: number, body: unknown): string | undefined {
  const [group, op] = tool.split(".");
  const msg = errorMessage(body);

  // Runtime logs of something with no container: Dokploy answers 500.
  if (op === "readLogs" && group !== "deployment" && /no container or service found/i.test(msg)) {
    const thing = group === "application" ? "app" : group === "compose" ? "compose service" : "database";
    return (
      `This ${thing} has no running container, so there are no runtime logs: it was never deployed, it is stopped, or its deploy failed. ` +
      `Check its status (${group}.one), and for a failed or missing deploy read its build log with deployment.readLogs (find the deployment with deployment.allByType).`
    );
  }
  return undefined;
}

export const dokployRules: IntegrationRules = { trim, explain, pagedTool, explainError };
