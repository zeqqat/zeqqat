import { SITE_DESCRIPTION } from "../../lib/seo";
import { describe, expect, it } from "vitest";
import { AGENT_DOCS } from "../../lib/agent-docs";
import { allDocs, docMarkdown, getDoc, headingIds, renderDoc } from "../../lib/docs";
import { getAllPosts } from "../../lib/blog";

describe("docs pages", () => {
  it("has a heading for every section zeqqat_docs links to", () => {
    for (const s of AGENT_DOCS) {
      expect(headingIds(getDoc(s.page)?.body ?? ""), `${s.page}#${s.id}`).toContain(s.id);
    }
  });

  it("gives every page real content and search text that fits", () => {
    for (const d of allDocs()) {
      expect(d.body.split(/\s+/).length, d.slug).toBeGreaterThan(250);
      expect(d.description.length, d.slug).toBeGreaterThanOrEqual(70);
      expect(d.description.length, d.slug).toBeLessThanOrEqual(160);
      expect(renderDoc(d.body), d.slug).not.toContain("{#");
      expect(docMarkdown(d), d.slug).not.toContain("{#");
    }
  });
});

describe("post search text", () => {
  it("fits what search results show", () => {
    for (const p of getAllPosts()) {
      expect(p.seoTitle.length, p.slug).toBeLessThanOrEqual(60);
      expect(p.description.length, p.slug).toBeLessThanOrEqual(160);
    }
  });
});

describe("the site description", () => {
  it("fits a search snippet", () => {
    expect(SITE_DESCRIPTION.length).toBeGreaterThanOrEqual(70);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
});
