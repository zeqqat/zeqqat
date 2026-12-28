// Where agents and registries find Zeqqat (lib/ai-catalog.ts). On its own so
// proxy.ts can read it without pulling the catalog in.
export const CATALOG_PATH = "/.well-known/ai-catalog.json";
export const ARD_PATH = "/.well-known/ard.json";
export const SERVER_CARD_PATH = "/mcp/server-card";

/** zeqqat.com only: a self-hosted install doesn't advertise itself. */
export const DISCOVERY_PATHS = [CATALOG_PATH, ARD_PATH, SERVER_CARD_PATH];

export const CATALOG_LINK = `<${CATALOG_PATH}>; rel="ai-catalog", <${ARD_PATH}>; rel="ard"`;
