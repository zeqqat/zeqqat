import { getServerSession } from "./session";
import { homePathFor } from "./workspace";

// Where "Go to dashboard" leads in the public site's top bar, or null when
// nobody is signed in. A failed session lookup counts as signed out, so a
// public page never breaks over it.
export async function signedInDashboard(): Promise<string | null> {
  try {
    const session = await getServerSession();
    return session?.user ? await homePathFor(session.user.id) : null;
  } catch {
    return null;
  }
}
