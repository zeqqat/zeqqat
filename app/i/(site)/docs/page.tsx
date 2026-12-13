import { DocsPage } from "@/components/DocsPage";
import { docPath, getDoc } from "@/lib/docs";
import { pageMeta } from "@/lib/seo";

const doc = getDoc("index")!;

export const metadata = pageMeta({ title: "Zeqqat docs", description: doc.description, path: docPath("index") });

export default function DocsIndex() {
  return <DocsPage doc={doc} />;
}
