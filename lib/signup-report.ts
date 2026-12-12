import { eq } from "drizzle-orm";
import { db } from "../db";
import { user as userTable } from "../db/schema";
import { getServerSession } from "./session";

// Accounts older than this are never reported: it keeps people who signed
// up before the event existed out of the count.
export const SIGNUP_REPORT_WINDOW_MS = 24 * 60 * 60 * 1000;

// Pure rule, tested on its own.
export function shouldReportSignup(u: { createdAt: Date; signupReportedAt: Date | null }, now = Date.now()): boolean {
  return u.signupReportedAt === null && now - u.createdAt.getTime() < SIGNUP_REPORT_WINDOW_MS;
}

// Who is looking at the page, as Umami needs it: whether their sign-up
// still has to reach Umami, and their account id (lib/umami.ts hashes it
// into the id Umami knows them by). Analytics must never break a page, so
// any failure means "nobody".
export async function umamiViewer(): Promise<{ report: boolean; userId: string | null }> {
  try {
    const session = await getServerSession();
    if (!session?.user) return { report: false, userId: null };
    const u = await db.query.user.findFirst({
      columns: { createdAt: true, signupReportedAt: true },
      where: eq(userTable.id, session.user.id),
    });
    return { report: !!u && shouldReportSignup(u), userId: session.user.id };
  } catch {
    return { report: false, userId: null };
  }
}
