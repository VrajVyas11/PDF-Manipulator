import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import PDFEditor from "@/app/(Core)/edit-pdf/PDFEditor";

export const metadata = toolMetadata("redact-pdf");

const JOB = { mode: "annotator", title: "Redact PDF", text: "Take private text out of a PDF for good, not only cover it." };

export default function Page() {
  return (
    <ToolPage slug="redact-pdf">
      <PDFEditor job={JOB} />
    </ToolPage>
  );
}
