import { openRouterStandIn, type Json, type Say } from "./openrouter-stand-in";

// For tests/e2e/scheduled-loops.spec.ts: a loop whose AI step makes a
// picture, and a connected OpenRouter account that is a stand-in, so a lap
// can run from the page to its end. Its model goes by what it was last told.
const KEY = `sk-or-v1-${"0e".repeat(32)}`;

function say(_key: string, body: Json): Say {
  const messages = body.messages as Json[];
  const step = messages.findLastIndex((m) => m.role === "user");
  if (String(messages[step].content).startsWith("All steps are done")) return { call: ["finish_lap", { summary: "Made this week's picture: a red bicycle.", kpi: 1 }] };
  const did = messages.slice(step).some((m) => m.role === "tool");
  return did
    ? { call: ["step_done", { result: { picture: "gen-1" } }] }
    : { call: ["zeqqat_create", { name: "createImagesJobs", instance: "studio", inputs: { model: "google/gemini-nano-banana-3", prompt: "A red bicycle" } }] };
}

export async function seedScheduled(userId: string, { orgId, ws }: { orgId: string; ws: string }) {
  const { url } = await openRouterStandIn({ keys: [KEY], say });
  const { db } = await import("../../db");
  const { instance, integration, organization } = await import("../../db/schema");
  const { encryptCredential } = await import("../../lib/crypto");
  const { newId } = await import("../../lib/id");
  const { giveInstance } = await import("../../lib/instance-ops");
  const { primaryConnection } = await import("../../lib/connections");
  const { createLoop } = await import("../../lib/loops/store");
  const { parseDefinition } = await import("../../lib/loops/definition");
  const { syncOfficialCatalog } = await import("../../lib/official-catalog");
  const { and, eq } = await import("drizzle-orm");
  await syncOfficialCatalog();
  const [org] = await db.select({ slug: organization.slug }).from(organization).where(eq(organization.id, orgId));
  const [app] = await db.select({ id: integration.id }).from(integration).where(and(eq(integration.slug, "openrouter"), eq(integration.official, true)));
  const id = newId();
  await db.insert(instance).values({ id, organizationId: orgId, integrationId: app.id, alias: "studio", baseUrl: url, credential: encryptCredential(KEY), lastStatus: "ok", lastValidatedAt: new Date(), createdByUserId: userId });
  await giveInstance(db, ws, id);
  await primaryConnection({ workspaceId: ws, organizationId: orgId, organizationSlug: org.slug, workspaceSlug: "production" } as Parameters<typeof primaryConnection>[0], userId);
  const parsed = parseDefinition(
    {
      trigger: { type: "interval", every: "Every Monday 9:00" },
      steps: [
        { id: "draw", title: "Make the picture", type: "ai", about: "Your AI thinks of a picture and has it made.", instructions: "Think of a picture for this week and start it." },
        { id: "post", title: "Put it on the site", type: "ai", about: "Uploads it.", instructions: "In the browser, open the site's editor and upload the picture." },
      ],
      kpi: { name: "Pictures made", aim: "up" },
      apps: ["openrouter"],
    },
    "growth",
  );
  if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
  await createLoop({ organizationId: orgId, workspaceId: ws, userId, name: "Weekly picture", description: "A new picture for the home page every week.", kind: "growth", definition: parsed.def, whatChanged: "First version.", why: "Started the loop." });
}
