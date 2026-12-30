import { APP_ABOUT, APP_TAGS, TAGS, type AppTag } from "./app-presets";

// Search and tags on the app lists: "Add an app" and the connected apps.
// Tags add up ("any of these") and narrow what the search found, the same as
// the filters on the Loops lists.

// `more`: other words an app is known by there (its instances' names).
export type FindableApp = { slug: string; name: string; more?: string[] };

export const tagsOf = (slug: string): AppTag[] => (Object.hasOwn(APP_TAGS, slug) ? APP_TAGS[slug] : []);

// The tags at least one of these apps has, so no pick finds nothing.
export const tagChoices = (apps: { slug: string }[]): AppTag[] => TAGS.filter((t) => apps.some((a) => tagsOf(a.slug).includes(t)));

// ?tag=DevOps,Social, as the address keeps it.
export const parseTags = (v: unknown): AppTag[] => (typeof v === "string" ? TAGS.filter((t) => v.split(",").includes(t)) : []);

// Every word has to be in the app's name, what it does, its tags or `more`.
export function findApps<T extends FindableApp>(apps: T[], q: string, tags: AppTag[]): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return apps.filter((a) => {
    const own = tagsOf(a.slug);
    if (tags.length && !tags.some((t) => own.includes(t))) return false;
    const about = Object.hasOwn(APP_ABOUT, a.slug) ? APP_ABOUT[a.slug] : "";
    const text = [a.name, a.slug, about, ...own, ...(a.more ?? [])].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
