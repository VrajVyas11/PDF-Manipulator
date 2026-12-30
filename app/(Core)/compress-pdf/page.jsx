import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import CompressPDF from "./CompressPDF";

export const metadata = toolMetadata("compress-pdf");

export default function Page() {
  return (
    <ToolPage slug="compress-pdf">
      <CompressPDF />
    </ToolPage>
  );
}
