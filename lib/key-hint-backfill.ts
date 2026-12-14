import { eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { instance } from "../db/schema";
import { decryptCredential } from "./crypto";
import { keyHint } from "./key-hint";
import { isOAuthSecret } from "./mcp-oauth";

// Keys saved before key hints existed get theirs once, on start. A key that
// can't be decrypted (a changed ZEQQAT_ENCRYPTION_KEY) is left without one.
export async function backfillKeyHints() {
  const rows = await db.select({ id: instance.id, credential: instance.credential }).from(instance).where(isNull(instance.keyHint));
  for (const r of rows) {
    try {
      const secret = decryptCredential(r.credential);
      // A sign-in's tokens get no hint: nothing of them is shown.
      await db.update(instance).set({ keyHint: isOAuthSecret(secret) ? { start: "", end: "" } : keyHint(secret) }).where(eq(instance.id, r.id));
    } catch {
      // leave it; the page then shows no summary for that key
    }
  }
}
