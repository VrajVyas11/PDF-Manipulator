import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import PDFEditor from "@/app/(Core)/edit-pdf/PDFEditor";

export const metadata = toolMetadata("annotate-pdf");

const JOB = { mode: "annotator", title: "Annotate PDF", text: "Highlight and underline text, draw, and add shapes, text and pictures." };

export default function Page() {
  return (
    <ToolPage slug="annotate-pdf">
      <PDFEditor job={JOB} />
    </ToolPage>
  );
}
