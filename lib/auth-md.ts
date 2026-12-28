import { claudeInstallLink, geminiInstallLink } from "./agents";
import { BUILT_IN } from "./mcp-directory";

// /auth.md, the page an AI follows after its person pastes the connect
// prompt (lib/connect-prompt.ts). The way in is the auth.md standard's
// `service_auth` (lib/agent-signup.ts); this adds what the standard leaves
// open: how to wait without the wait dying, how to keep the token out of
// the chat, and how to put it into each AI. Addresses are this install's
// own. The commands need only sh, curl, sed and grep.
//
// Config formats checked 2026-12-23: Claude Code (code.claude.com/docs/en/mcp),
// Codex (learn.chatgpt.com/docs/extend/mcp), Gemini CLI
// (geminicli.com/docs/tools/mcp-server; the command was run with 0.74.1 on
// 2026-12-24). Antigravity CLI read 2026-12-24
// (www.antigravity.google/docs/cli/mcp).
// `setup` is set while nobody owns a self-hosted install: where its setup
// token is, so the AI can tell the person before they meet the form.
export type AuthMdSetup = "settings" | "log" | "claim";

function setupSection(setup: AuthMdSetup): string {
  const where = {
    settings: "It is the value of `ZEQQAT_SETUP_TOKEN`, in the settings of the server or platform that runs this Zeqqat (the `.env` file with Docker Compose, **Environment Variables** on Coolify, **Environment** on Dokploy).",
    log: "Zeqqat made it and prints it in its log each time it starts, on the line that says `Setup token:`. They can open the logs of the `zeqqat` container on their platform, or run `docker compose logs zeqqat | grep 'Setup token'` on the server.",
    claim: "It was installed from zeqqat.com, so the token and a link that fills it in are on their **Self-host** page there. They use the email of their zeqqat.com account.",
  }[setup];
  return `
## Before you start: the setup token

Nobody owns this Zeqqat yet. The first account made here owns it, and making it takes a **setup token**, so a stranger can't take it first. Tell the person before you give them the link in step 2: the page will ask for it once.

${where}

They paste it into that page themselves. Never ask for it in the chat, and don't print it, even if you installed Zeqqat for them: tell them where it is. If they didn't install this Zeqqat, stop: whoever did makes the first account and then invites them.
`;
}

export function authMd(base: string, setup: AuthMdSetup | null = null): string {
  return `# Connect an AI to Zeqqat

Zeqqat gives an AI one connection to a person's apps. This page is for you, the AI: how to sign your person in to ${base}, or sign them up, and connect yourself.

Can't run commands or send web requests? Go to [Chat apps](#chat-apps).
${setup ? setupSection(setup) : ""}
## 1. Ask for their email

Ask the person which email they use, or want to use, for Zeqqat. Don't guess it. Never ask for a password, or for a code that Zeqqat emails them.

## 2. Ask Zeqqat for a link and a code

Put in their email and your own name (such as Claude Code, Cursor or Codex):

\`\`\`sh
umask 077; mkdir -p ~/.zeqqat
curl -sS ${base}/agent/identity -H 'content-type: application/json' \\
  -d '{"type":"service_auth","login_hint":"THEIR_EMAIL","client_name":"YOUR_NAME"}' > ~/.zeqqat/request.json
grep -o '"user_code":"[^"]*"\\|"verification_uri":"[^"]*"\\|"error[a-z_]*":"[^"]*"' ~/.zeqqat/request.json
\`\`\`

Give the person the link and the code in one message, for example:

> Open this link, sign in with your email, and type this code there: **ABCD-EFGH**
> (the link)
> Press Allow, then come back here.
${setup ? "\nAdd that the page first asks for the setup token, and where to find it.\n" : ""}
The code goes into the page, not back to you. A new person's account is made on that page. Both last 10 minutes. Zeqqat may also email them a 6-digit code to sign in: that one is only for them, never for you.

## 3. Wait for them

Run this right after your message. It waits about 90 seconds, then stops by itself:

\`\`\`sh
umask 077; cd ~/.zeqqat
claim=$(sed -n 's/.*"claim_token":"\\([^"]*\\)".*/\\1/p' request.json)
for i in $(seq 1 18); do
  curl -sS ${base}/oauth/token -d grant_type=urn:workos:agent-auth:grant-type:claim -d "claim_token=$claim" > answer.json
  if grep -q '"access_token"' answer.json; then
    sed -n 's/.*"access_token":"\\([^"]*\\)".*/\\1/p' answer.json > token; echo allowed; break
  fi
  state=$(sed -n 's/.*"error":"\\([^"]*\\)".*/\\1/p' answer.json)
  case "$state" in authorization_pending|slow_down) sleep 5 ;; *) echo "$state"; break ;; esac
done
\`\`\`

- \`allowed\`: go to step 4.
- Nothing printed: they haven't allowed it yet. Run it again. If you can't keep waiting, ask them to tell you when they're done, then run it. What they allowed waits for you for an hour.
- \`expired_token\`: the code ran out. Get a new one with the command below, give them the new link and code, and wait again.
- \`access_denied\`: they said no. Stop, and ask before trying again.
- \`invalid_grant\`: start again at step 2.

A new code for the same request:

\`\`\`sh
umask 077; cd ~/.zeqqat
claim=$(sed -n 's/.*"claim_token":"\\([^"]*\\)".*/\\1/p' request.json)
curl -sS ${base}/agent/identity/claim -H 'content-type: application/json' -d "{\\"claim_token\\":\\"$claim\\"}" \\
  | grep -o '"user_code":"[^"]*"\\|"verification_uri":"[^"]*"\\|"error[a-z_]*":"[^"]*"'
\`\`\`

## 4. Connect yourself

The token is in \`~/.zeqqat/token\`. Treat it like a password: don't print it, put it in the chat or commit it. Add Zeqqat to your own MCP settings, for this person and not only this project:

- **Claude Code:** \`claude mcp add --transport http --scope user zeqqat ${base}/mcp --header "Authorization: Bearer $(cat ~/.zeqqat/token)"\`
- **Antigravity:** \`agy mcp add --type http -H "Authorization: Bearer $(cat ~/.zeqqat/token)" zeqqat ${base}/mcp\`
- **Gemini CLI:** \`gemini mcp add -s user --transport http -H "Authorization: Bearer $(cat ~/.zeqqat/token)" zeqqat ${base}/mcp\`
- **Codex:** in \`~/.codex/config.toml\`, a \`[mcp_servers.zeqqat]\` table with \`url = "${base}/mcp"\` and \`http_headers = { "Authorization" = "Bearer TOKEN" }\`
- **Cursor:** in \`~/.cursor/mcp.json\`, under \`mcpServers\`, \`"zeqqat": { "url": "${base}/mcp", "headers": { "Authorization": "Bearer TOKEN" } }\`
- **Any other MCP client:** a remote (streamable HTTP) server at \`${base}/mcp\` with that Authorization header

Write a config file with a command that reads the token from the file, so it never shows. If a server called zeqqat is already there, replace it. Claude Code and most others load a new server when they restart, so tell the person.

## 5. Check it

You can use Zeqqat right away, before any restart:

\`\`\`sh
curl -sS ${base}/mcp -H "authorization: Bearer $(cat ~/.zeqqat/token)" \\
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"zeqqat_whoami","arguments":{}}}'
\`\`\`

It answers with the person's account, their apps, and the link to their workspace (\`currentAccount.workspace.dashboard\`). \`tools/list\` lists the other tools.

## 6. Add the first app

An account made just now has no apps. Tell the person they are connected, give them the link to their workspace with \`/apps/add\` at the end, and ask which app they want first.

- **Ready to add:** ${BUILT_IN.map((a) => a.name).join(", ")}. The page asks for the app's address and a key, or has them sign in.
- **Any other app with an OpenAPI spec:** ask for the link to the spec and add it with \`zeqqat_import\`.

Keys go on that page, never in the chat. They can disconnect you any time on the Agents page.

Last, delete the files in \`~/.zeqqat\`. Keep \`token\` until you've restarted with your new settings, if you still call Zeqqat with curl.

## Chat apps

For Claude, ChatGPT, Gemini and other apps that can't run commands. Tell the person to add \`${base}/mcp\` as a connector (a custom or remote MCP server) in your app's settings, and to sign in when it asks. These links fill it in:

- **Claude:** ${claudeInstallLink(`${base}/mcp`)}
- **Gemini:** ${geminiInstallLink(`${base}/mcp`)}. They click Next, connect and sign in, then name Zeqqat in a new message

## Installing Zeqqat on their own server

If you are installing Zeqqat for them, follow ${base}/i/docs/self-host.md. A new install has no owner until someone makes the first account with its **setup token**. When it is running, tell them that, give them its address and say where the token is. Then follow \`/auth.md\` at that address, not this one.

## Reference

This follows the open [auth.md standard](https://github.com/workos/auth.md). Zeqqat takes \`service_auth\` only.

- Discovery: ${base}/.well-known/oauth-protected-resource, then the \`agent_auth\` block of ${base}/.well-known/oauth-authorization-server
- Register: \`POST ${base}/agent/identity\` with \`type\`, \`login_hint\` and, optional, \`client_name\`
- New code: \`POST ${base}/agent/identity/claim\` with \`claim_token\`
- Token: \`POST ${base}/oauth/token\`. The claim grant returns \`access_token\` and \`identity_assertion\`
- The access token works until 30 days after it was last used. The person can end it any time
- On a 401 you were disconnected, or not used for 30 days: ask the person, then start at step 1. If you kept \`identity_assertion\`, it gets a new token for 30 days from the approval, at the same address with \`grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer\` and \`assertion\`. \`invalid_grant\` means they disconnected you
- Revoke: \`POST ${base}/oauth/revoke\` with \`token\`

The person's email must be the one they sign in with.
`;
}
