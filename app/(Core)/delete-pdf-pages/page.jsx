import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import MergePDFs from "@/app/(Core)/merge-pdf/MergePDFs";

export const metadata = toolMetadata("delete-pdf-pages");

const JOB = { title: "Delete PDF pages", text: "Take out the pages you do not need and keep the rest.", art: "split", ending: "edited" };

export default function Page() {
  return (
    <ToolPage slug="delete-pdf-pages">
      <MergePDFs job={JOB} />
    </ToolPage>
  );
}
