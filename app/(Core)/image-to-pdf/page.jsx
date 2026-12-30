import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import ImageToPDF from "./ImageToPDF";

export const metadata = toolMetadata("image-to-pdf");

export default function Page() {
  return (
    <ToolPage slug="image-to-pdf">
      <ImageToPDF />
    </ToolPage>
  );
}
