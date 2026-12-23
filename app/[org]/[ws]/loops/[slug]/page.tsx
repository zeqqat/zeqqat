import { LoopPage } from "../../../../../components/loops/LoopPage";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function OneLoopPage({ params, searchParams }: Props) {
  return <LoopPage slug={(await params).slug} query={await searchParams} scope="workspace" />;
}
