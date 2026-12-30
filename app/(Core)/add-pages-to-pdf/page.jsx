import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import AddPages from "./AddPages";

export const metadata = toolMetadata("add-pages-to-pdf");

export default function Page() {
  return (
    <ToolPage slug="add-pages-to-pdf">
      <AddPages />
    </ToolPage>
  );
}
