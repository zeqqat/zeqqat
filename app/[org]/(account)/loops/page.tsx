import { LoopList } from "../../../../components/loops/LoopList";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LoopsPage({ searchParams }: Props) {
  return <LoopList scope="account" query={await searchParams} />;
}
