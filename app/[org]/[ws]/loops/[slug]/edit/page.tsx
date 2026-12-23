import { EditLoopPage } from "../../../../../../components/loops/LoopEdit";

export default async function EditLoop({ params }: { params: Promise<{ slug: string }> }) {
  return <EditLoopPage slug={(await params).slug} scope="workspace" />;
}
