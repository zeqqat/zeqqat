import { describe, expect, it } from "vitest";
import { getAllPosts, getPost } from "../../lib/blog";

describe("blog videos", () => {
  it("puts the post's video where the body says [video]", () => {
    const post = getPost("what-is-mcp");
    expect(post?.video?.id).toBe("5WOwAl8-m-I");
    expect(post?.html).toContain('src="https://www.youtube-nocookie.com/embed/5WOwAl8-m-I"');
  });

  it("leaves no [video] line showing in any post", () => {
    for (const p of getAllPosts()) expect(p.html, p.slug).not.toContain("<p>[video]</p>");
  });
});
