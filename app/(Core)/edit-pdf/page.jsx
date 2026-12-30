import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import PDFEditor from "./PDFEditor";

export const metadata = toolMetadata("edit-pdf");

export default function Page() {
  return (
    <ToolPage slug="edit-pdf">
      <PDFEditor />
    </ToolPage>
  );
}
