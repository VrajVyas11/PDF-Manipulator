import ToolPage from "@/components/Seo/ToolPage";
import { toolMetadata } from "@/lib/seo/metadata";
import PDFEditor from "@/app/(Core)/edit-pdf/PDFEditor";

export const metadata = toolMetadata("sign-pdf");

const JOB = { mode: "editor", sign: true, title: "Sign PDF", text: "Draw, type or add a picture of your signature, and put it on the page." };

export default function Page() {
  return (
    <ToolPage slug="sign-pdf">
      <PDFEditor job={JOB} />
    </ToolPage>
  );
}
