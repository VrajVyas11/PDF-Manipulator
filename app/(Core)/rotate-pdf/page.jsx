import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import MergePDFs from "@/app/(Core)/merge-pdf/MergePDFs";

export const metadata = toolMetadata("rotate-pdf");

const JOB = { title: "Rotate PDF", text: "Turn one page or all of them, and save the PDF that way.", art: "addpages", ending: "rotated", turnAll: true };

export default function Page() {
  return (
    <ToolPage slug="rotate-pdf">
      <MergePDFs job={JOB} />
    </ToolPage>
  );
}
