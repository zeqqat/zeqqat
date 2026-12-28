import { aiCatalog, discoveryJson, discoveryPreflight } from "../../../lib/ai-catalog";

// What Zeqqat offers, for agents and registries (lib/ai-catalog.ts). The
// same document is at /.well-known/ai-catalog.json and /.well-known/ard.json.
export function GET(request: Request) {
  return discoveryJson(request, aiCatalog(), "application/ai-catalog+json");
}
export const OPTIONS = discoveryPreflight;
