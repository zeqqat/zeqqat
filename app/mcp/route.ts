import { movedNotice, resourceMetadataUrl, sunsetNotice } from "../../lib/connections";
import { publicUrl } from "../../lib/env";
import { FIXED_MCP_PATH, resolveFixedToken } from "../../lib/fixed-mcp";
import { serveMcp, serveSunset, unauthorized } from "../../lib/mcp-server";

export const dynamic = "force-dynamic";

// zeqqat.com/mcp, the address everyone pastes into their agent
// (lib/fixed-mcp.ts). Signing in here picks one of the person's MCP URLs;
// every call then runs exactly as it would on that URL.

function allowedOrigins(): Set<string> {
  const extra = (process.env.ZEQQAT_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return new Set([new URL(publicUrl()).origin, ...extra]);
}

function withVary(res: Response): Response {
  res.headers.set("vary", "Accept");
  return res;
}

export async function POST(request: Request) {
  // DNS rebinding guard, as on every MCP URL.
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins().has(origin)) {
    return withVary(Response.json({ error: "forbidden", error_description: "Origin not allowed" }, { status: 403 }));
  }
  const found = await resolveFixedToken(request);
  if (!found) return withVary(unauthorized(resourceMetadataUrl(FIXED_MCP_PATH)));
  const { ctx, conn } = found;

  const sunset = await sunsetNotice(conn);
  if (sunset.state === "cutoff") return withVary(await serveSunset(request, sunset.text));
  ctx.notice = [movedNotice(conn), sunset.text].filter(Boolean).join(" ") || null;
  ctx.connectionName = conn.name;
  ctx.connectionShortId = conn.shortId;
  return withVary(await serveMcp(request, ctx, `mcp:${ctx.userId}:${ctx.oauthClientId}:${conn.id}`));
}

// Like an MCP URL: no event stream and no page here.
function notAllowed() {
  return new Response(null, { status: 405, headers: { allow: "POST", vary: "Accept" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;
