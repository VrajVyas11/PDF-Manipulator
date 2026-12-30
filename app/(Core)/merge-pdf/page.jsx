import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import MergePDFs from "./MergePDFs";

export const metadata = toolMetadata("merge-pdf");

export default function Page() {
  return (
    <ToolPage slug="merge-pdf">
      <MergePDFs />
    </ToolPage>
  );
}
