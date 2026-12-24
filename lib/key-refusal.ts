// What to tell someone whose app refused the key check. An app often says
// why in its answer ({"message": "..."}), and it isn't always the key.
// "{app}" is filled in with the app's name by the caller.
export function keyRefusal(status: number, body: string): string | null {
  if (status === 401) return "{app} didn't accept that key. Check it, or create a new one.";
  if (status !== 403) return null;

  const said = reasonIn(body);
  // A self-hosted Coolify starts with its API off, and refuses good keys
  // until it is on.
  if (/API is disabled/i.test(said)) {
    return "{app}'s API is switched off, so it refuses every key. In {app}, open Keys & Tokens, API Tokens, click Enable API access, set it to Enabled, then save here again.";
  }
  if (said) return `{app} refused that key and said: "${said}"`;
  return "{app} refused that key. Check that it has permission to read, or create a new one.";
}

function reasonIn(body: string): string {
  try {
    const json: unknown = JSON.parse(body);
    const message = json && typeof json === "object" ? (json as { message?: unknown }).message : null;
    return typeof message === "string" ? message.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  } catch {
    return "";
  }
}
