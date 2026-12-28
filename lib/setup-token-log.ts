import { publicUrl } from "./env";
import { awaitingSetupToken } from "./password-auth";
import { setupToken, setupTokenPlace } from "./setup-token";

// On start, while nobody owns this install: print the token it made. One
// from ZEQQAT_SETUP_TOKEN is never printed, only where it is.
export async function logSetupToken(): Promise<void> {
  if (!(await awaitingSetupToken())) return;
  if (setupTokenPlace() === "settings") {
    console.log("[zeqqat] nobody owns this Zeqqat yet. The first account needs the token in ZEQQAT_SETUP_TOKEN");
    return;
  }
  console.log(`[zeqqat] nobody owns this Zeqqat yet. Open ${publicUrl().replace(/\/$/, "")}/signin and create the first account with this token`);
  console.log(`[zeqqat] Setup token: ${setupToken()}`);
}
