import { connectOptions } from "../../../../lib/agent-list";
import { getServerSession } from "../../../../lib/session";
import { APP_VERSION } from "../../../../lib/version";
import { listUserWorkspaces } from "../../../../lib/workspace";
import { zipFiles } from "../../../../lib/zip";

export const dynamic = "force-dynamic";

// GET /api/agent-plugin/<MCP URL id>: an Agent Plugins zip (plugin.json and
// mcp.json at its root) that points at this one MCP URL. For agents that
// take a plugin upload but have no field for a URL, like Perplexity. Only
// for someone who may use that MCP URL (lib/agent-list.ts connectOptions).
// Nothing secret is inside: signing in still happens in the agent.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession();
  if (!session?.user) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const options = await connectOptions(session.user.id, await listUserWorkspaces(session.user.id));
  const url = options.find((o) => o.id === id);
  if (!url) return new Response("No such MCP URL.", { status: 404 });

  const slug = `zeqqat-${url.name}-${url.shortId}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const zip = zipFiles([
    {
      path: "plugin.json",
      content: JSON.stringify(
        {
          $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
          name: slug,
          version: APP_VERSION,
          description: `Zeqqat, one connection from your AI to your apps, through the MCP URL ${url.name}/${url.shortId}. Your agent never holds your app keys; Zeqqat enforces permissions and logs every call.`,
          author: { name: "Zeqqat", url: "https://zeqqat.com" },
          homepage: "https://zeqqat.com/i/docs",
          repository: "https://github.com/zeqqat/zeqqat",
          license: "Apache-2.0",
        },
        null,
        2,
      ),
    },
    {
      path: "mcp.json",
      content: JSON.stringify(
        {
          $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
          mcpServers: { zeqqat: { type: "streamable-http", url: url.url } },
        },
        null,
        2,
      ),
    },
  ]);
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${slug}.zip"`,
      "cache-control": "no-store",
    },
  });
}
