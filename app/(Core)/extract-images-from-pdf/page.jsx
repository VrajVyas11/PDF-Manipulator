import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import ExtractImages from "./ExtractImages";

export const metadata = toolMetadata("extract-images-from-pdf");

export default function Page() {
  return (
    <ToolPage slug="extract-images-from-pdf">
      <ExtractImages />
    </ToolPage>
  );
}
