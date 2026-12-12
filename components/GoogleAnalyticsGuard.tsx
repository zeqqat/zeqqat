"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { isPublicPage } from "../lib/google-analytics";

// The root layout stays mounted across client-side navigation, so a tag
// loaded on a public page would keep counting after a click into the
// dashboard. GA's own opt-out flag switches it off for any page that isn't
// public, and back on when the visitor returns to one.
export function GoogleAnalyticsGuard({ id }: { id: string }) {
  const pathname = usePathname();
  useLayoutEffect(() => {
    (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = !isPublicPage(pathname);
  }, [id, pathname]);
  return null;
}
