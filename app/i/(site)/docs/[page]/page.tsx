import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsPage } from "@/components/DocsPage";
import { DOC_SLUGS, docPath, getDoc } from "@/lib/docs";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ page: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_SLUGS.filter((s) => s !== "index").map((page) => ({ page }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const doc = getDoc((await params).page);
  if (!doc) return {};
  return pageMeta({ title: doc.title, description: doc.description, path: docPath(doc.slug) });
}

export default async function Page({ params }: Props) {
  const { page } = await params;
  const doc = page === "index" ? null : getDoc(page);
  if (!doc) notFound();
  return <DocsPage doc={doc} />;
}
