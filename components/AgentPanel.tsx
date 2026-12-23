import { CopyButton } from "./CopyButton";
import { CHATGPT_PLUGINS_URL, GROK_CONNECTORS_URL, claudeInstallLink, type AgentKey } from "../lib/agents";

const cursorConfig = (mcpUrl: string) => `{
  "mcpServers": {
    "zeqqat": {
      "url": "${mcpUrl}"
    }
  }
}`;

// A copyable block of several lines, e.g. a chat message to send an agent.
export function TextBox({ label, text }: { label: string; text: string }) {
  return (
    <div className="zq-cbox">
      <div className="zq-cbox-top">
        <span className="zq-cbox-label">{label}</span>
        <CopyButton text={text} />
      </div>
      <pre className="zq-cbox-block is-wrap">
        <code>{text}</code>
      </pre>
    </div>
  );
}

function UrlBox({ label, text }: { label: string; text: string }) {
  return (
    <div className="zq-cbox">
      <div className="zq-cbox-top">
        <span className="zq-cbox-label">{label}</span>
      </div>
      <div className="zq-cbox-row">
        <code>{text}</code>
        <CopyButton text={text} />
      </div>
    </div>
  );
}

// Steps checked against each vendor's own docs on 2026-11-12. These menus
// move often, so when one changes, check the source again and update the date:
//   Claude      https://claude.com/docs/connectors/custom/add-unlisted
//   Claude Code https://code.claude.com/docs/en/mcp
//   ChatGPT     https://help.openai.com/en/articles/12584461 (checked in ChatGPT 2026-11-29: Plugins, Add, Add custom MCP server; the icon is a PNG upload in that form, 256px, under 10 KB; ChatGPT ignores the server's own icons)
//   Cursor      https://cursor.com/docs/mcp/install-links
//   Grok        https://docs.x.ai/grok/connectors
//   Grok Bot    https://composio.dev/content/how-to-add-mcp-servers-to-grok-bot (no xAI doc yet)
//   Muse        https://anythingmcp.com/guides/clients/muse (no Meta doc found)
//   Gemini CLI  https://github.com/google-gemini/gemini-cli (docs/tools/mcp-server.md)
//   Perplexity  https://www.perplexity.ai/help-center/en/articles/11502712-local-and-remote-mcps-for-perplexity (2026-11-30: Plugins, Add custom; remote MCP servers work inside uploaded plugins; custom connectors on Pro, Max, Enterprise)
//   Windsurf    https://docs.windsurf.com/windsurf/cascade/mcp (checked 2026-11-29)
//
// Claude and Cursor open from their buttons (AgentPicker); their panels say
// what to click once the app is open.
// `urlId` (the MCP URL's id) lets Perplexity's steps offer a plugin made for
// this URL (app/api/agent-plugin/[id]).
export function AgentPanel({ agent, mcpUrl, urlId }: { agent: AgentKey; mcpUrl: string; urlId?: string }) {
  switch (agent) {
    case "claude":
      return (
        <div>
          <ol className="zq-steps">
            <li>
              Claude opens with Zeqqat filled in. Click <b>Add</b>
            </li>
            <li>
              Click <b>Connect</b> and sign in
            </li>
          </ol>
          <p className="zq-note">
            On Team and Enterprise plans, an Owner adds it once{" "}
            <a className="zq-textlink" href={claudeInstallLink(mcpUrl, true)} target="_blank" rel="noreferrer">
              with this link
            </a>
            , then each member clicks <b>Connect</b> under <b>Customize → Connectors</b>.
          </p>
        </div>
      );
    case "claudecode": {
      const cmd = `claude mcp add --transport http zeqqat ${mcpUrl}`;
      return (
        <div>
          <UrlBox label="Terminal" text={cmd} />
          <ol className="zq-steps">
            <li>
              Run it, then start Claude Code and run <code>/mcp</code>
            </li>
            <li>
              Select <b>zeqqat</b> and sign in when the browser opens
            </li>
          </ol>
        </div>
      );
    }
    case "chatgpt":
      return (
        <div>
          <UrlBox label="MCP server URL" text={mcpUrl} />
          <ol className="zq-steps">
            <li>
              Open{" "}
              <a className="zq-textlink" href={CHATGPT_PLUGINS_URL} target="_blank" rel="noreferrer">
                <b>chatgpt.com/plugins</b>
              </a>
              , click <b>Add</b>, then <b>Add custom MCP server</b>
            </li>
            <li>
              For <b>Icon</b>, add{" "}
              <a className="zq-textlink" href="/zeqqat-square-256.png" download="zeqqat.png">
                Zeqqat&rsquo;s icon
              </a>
              . ChatGPT only shows the icon you add here
            </li>
            <li>
              Name it <b>Zeqqat</b>, paste the URL, keep <b>OAuth</b>, click <b>Create</b> and sign in
            </li>
          </ol>
          <p className="zq-note">
            On Business and Enterprise, an admin allows custom MCP servers first, under <b>Create custom MCP servers</b> in
            workspace settings.
          </p>
        </div>
      );
    case "cursor": {
      const config = cursorConfig(mcpUrl);
      return (
        <div>
          <ol className="zq-steps">
            <li>
              Cursor asks to install <b>zeqqat</b>. Click <b>Install</b>
            </li>
            <li>Sign in when Cursor asks</li>
          </ol>
          <p className="zq-note">
            Didn&rsquo;t open? Add this to <code>~/.cursor/mcp.json</code> instead.
          </p>
          <div className="zq-cbox">
            <div className="zq-cbox-top">
              <span className="zq-cbox-label">~/.cursor/mcp.json</span>
              <CopyButton text={config} />
            </div>
            <pre className="zq-cbox-block">
              <code>{config}</code>
            </pre>
          </div>
        </div>
      );
    }
    case "grok":
      return (
        <div>
          <UrlBox label="MCP server URL" text={mcpUrl} />
          <ol className="zq-steps">
            <li>
              Open{" "}
              <a className="zq-textlink" href={GROK_CONNECTORS_URL} target="_blank" rel="noreferrer">
                <b>grok.com/connectors</b>
              </a>{" "}
              and click <b>New Connector</b>, then <b>Custom</b>
            </li>
            <li>Paste the URL and sign in</li>
          </ol>
          <p className="zq-note">
            Using Grok Bot? Send it this message, click <b>Add it</b>, then <b>Authorize</b>.
          </p>
          <TextBox label="Message" text={`Add a custom MCP server called zeqqat at ${mcpUrl}`} />
        </div>
      );
    case "muse":
      return (
        <div>
          <TextBox
            label="Message"
            text={`Create a Custom Connector for a new remote MCP server, then connect to it:\nName: Zeqqat\nTransport: remote streamable HTTP\nURL: ${mcpUrl}\nAuth: OAuth`}
          />
          <ol className="zq-steps">
            <li>Send this to Muse, on the web, in the app or in WhatsApp</li>
            <li>Sign in when Muse opens the sign-in page</li>
          </ol>
          <p className="zq-note">
            Or add it under <b>Settings → Connectors → Add custom connector</b>. Muse is available in the US and Canada.
          </p>
        </div>
      );
    case "gemini": {
      const cmd = `gemini mcp add --transport http zeqqat ${mcpUrl}`;
      return (
        <div>
          <UrlBox label="Gemini CLI" text={cmd} />
          <ol className="zq-steps">
            <li>
              Run it, then start Gemini CLI and run <code>/mcp auth zeqqat</code>
            </li>
            <li>Sign in when the browser opens</li>
          </ol>
          <p className="zq-note">
            In the Gemini app, add a custom connector with this URL and sign in when asked. Gemini only uses it when you
            start a message with <code>@Zeqqat</code> and ask it to use Zeqqat (for example &ldquo;use Zeqqat to show what&rsquo;s running
            on my Dokploy&rdquo;). It asks you to allow each call.
          </p>
          <UrlBox label="MCP server URL" text={mcpUrl} />
        </div>
      );
    }
    case "perplexity":
      return (
        <div>
          {urlId && (
            <>
              <a className="zq-action zq-action-primary zq-ag-open" href={`/api/agent-plugin/${urlId}`} download>
                Download the Zeqqat plugin
              </a>
              <ol className="zq-steps">
                <li>
                  In Perplexity, open <b>Plugins</b>, click <b>Add custom</b>, then <b>Upload plugin or skill</b>
                </li>
                <li>Choose the file you just downloaded. It already points at this MCP URL</li>
                <li>Connect Zeqqat and sign in when Perplexity asks</li>
              </ol>
              <p className="zq-note">On Pro, Max or Enterprise you can also add a custom connector with the URL below (Remote, OAuth).</p>
            </>
          )}
          <UrlBox label="MCP server URL" text={mcpUrl} />
          {!urlId && (
            <ol className="zq-steps">
              <li>
                In Perplexity, open <b>Plugins</b> and click <b>Add custom</b>
              </li>
              <li>
                Add a custom connector: name it <b>Zeqqat</b>, paste the URL, choose <b>OAuth</b>
              </li>
              <li>Sign in when Perplexity asks</li>
            </ol>
          )}
        </div>
      );
    case "windsurf": {
      const config = `{
  "mcpServers": {
    "zeqqat": {
      "serverUrl": "${mcpUrl}"
    }
  }
}`;
      return (
        <div>
          <div className="zq-cbox">
            <div className="zq-cbox-top">
              <span className="zq-cbox-label">~/.codeium/windsurf/mcp_config.json</span>
              <CopyButton text={config} />
            </div>
            <pre className="zq-cbox-block">
              <code>{config}</code>
            </pre>
          </div>
          <ol className="zq-steps">
            <li>
              In Windsurf, open <b>Cascade → MCP servers → View raw config</b> and add this
            </li>
            <li>
              Click <b>Refresh</b> and sign in when the browser opens
            </li>
          </ol>
        </div>
      );
    }
    case "other":
      return (
        <div>
          <UrlBox label="MCP server URL" text={mcpUrl} />
          <p className="zq-note">
            Add it as a streamable HTTP server and sign in when asked. In VS Code, run <b>MCP: Add Server</b>, choose{" "}
            <b>HTTP</b> and paste it.
          </p>
        </div>
      );
  }
}
