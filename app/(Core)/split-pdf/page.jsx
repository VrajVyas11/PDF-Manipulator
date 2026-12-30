import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import SplitPDF from "./SplitPDF";

export const metadata = toolMetadata("split-pdf");

export default function Page() {
  return (
    <ToolPage slug="split-pdf">
      <SplitPDF />
    </ToolPage>
  );
}
