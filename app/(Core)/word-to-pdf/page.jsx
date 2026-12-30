import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import WordToPDF from "./WordToPDF";

export const metadata = toolMetadata("word-to-pdf");

export default function Page() {
  return (
    <ToolPage slug="word-to-pdf">
      <WordToPDF />
    </ToolPage>
  );
}
