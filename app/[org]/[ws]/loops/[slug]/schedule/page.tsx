import { SchedulePage } from "../../../../../../components/loops/Schedule";

export default async function LoopSchedule({ params }: { params: Promise<{ slug: string }> }) {
  return <SchedulePage slug={(await params).slug} scope="workspace" />;
}
