import { getPost, getPostSlugs } from "@/lib/blog";
import { hubOf } from "@/lib/blog-hubs";
import { ogImage, OG_SIZE } from "@/lib/og-image";

export const alt = "Zeqqat blog";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamicParams = false;

export function generateStaticParams() {
  return getPostSlugs().map((slug) => ({ hub: hubOf(slug) ?? "", slug }));
}

// Each post's share card carries its own title.
export default async function Image({ params }: { params: Promise<{ hub: string; slug: string }> }) {
  const { slug } = await params;
  const post = getPost(slug);
  return ogImage({ label: "Zeqqat blog", title: post?.title ?? "Zeqqat blog" });
}
