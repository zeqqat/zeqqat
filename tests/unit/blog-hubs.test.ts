import { describe, expect, it } from "vitest";
import { getAllPosts } from "../../lib/blog";
import { HUBS, POST_HUB, legacyBlogRedirects, postPath } from "../../lib/blog-hubs";
import { AI_PAGES, aiPage, appCatalog } from "../../lib/ipages";

describe("blog hubs", () => {
  it("puts every post in a hub that exists", () => {
    const hubs = new Set(HUBS.map((h) => h.slug));
    for (const p of getAllPosts()) {
      expect(POST_HUB[p.slug], p.slug).toBeTruthy();
      expect(hubs.has(POST_HUB[p.slug]), p.slug).toBe(true);
    }
  });

  it("redirects every old /blog address to its new one", () => {
    const r = legacyBlogRedirects();
    for (const p of getAllPosts()) {
      expect(r.find((x) => x.source === `/blog/${p.slug}`)?.destination).toBe(postPath(p.slug));
    }
    expect(r.find((x) => x.source === "/blog")?.destination).toBe("/i/blog");
  });
});

describe("/i pages", () => {
  it("has a unique slug for every AI page", () => {
    const slugs = AI_PAGES.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(aiPage("claude")?.name).toBe("Claude");
    expect(aiPage("nope")).toBeNull();
  });

  it("reads Dokploy's tool counts from the catalog", () => {
    const c = appCatalog("dokploy");
    expect(c).not.toBeNull();
    expect(c!.read + c!.create + c!.edit + c!.delete).toBe(c!.total);
  });
});
