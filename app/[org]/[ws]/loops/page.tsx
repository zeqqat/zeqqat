import { LoopList } from "../../../../components/loops/LoopList";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LoopsPage({ searchParams }: Props) {
  return <LoopList scope="workspace" query={await searchParams} />;
}
