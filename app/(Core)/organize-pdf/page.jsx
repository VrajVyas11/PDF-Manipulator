import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import MergePDFs from "@/app/(Core)/merge-pdf/MergePDFs";

export const metadata = toolMetadata("organize-pdf");

const JOB = { title: "Organize PDF", text: "Drag the pages into a new order, turn them or take them out.", art: "merge", ending: "organized" };

export default function Page() {
  return (
    <ToolPage slug="organize-pdf">
      <MergePDFs job={JOB} />
    </ToolPage>
  );
}
