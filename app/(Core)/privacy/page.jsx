import { Name, Text } from "@/components/Seo/Guide";
import TextPage from "@/components/Seo/TextPage";
import { textMetadata } from "@/lib/seo/metadata";
import { GOOGLE_ANALYTICS_ID, SITE_REPO } from "@/lib/seo/site";

export const metadata = textMetadata({
  slug: "privacy",
  title: "Privacy: what this site sees and what it does not",
  description: "Your PDF files are not uploaded. Read what PDF Manipulator keeps in your browser, which visits it counts and which services it uses for that.",
});

const PARTS = [
  ["Your files", "Files that you open are read by your own browser and are not sent to a server. We cannot see them, their names or what is in them."],
  ["What your browser keeps", "The PDF Editor stores the document you are working on in your browser, so that you can continue later. It keeps one document at a time. Press “Discard” on its start screen, or clear the data of this site, to remove it."],
  ["Counting visits", "Vercel Web Analytics and Vercel Speed Insights count which pages are opened, from which country and website, with what kind of device and how fast the pages load. They set no cookies and do not follow you to other sites."],
  ...(GOOGLE_ANALYTICS_ID
    ? [
        ["Google Analytics", "Google Analytics counts visits, and which tool saved a file. It uses cookies to tell visits apart. In the European Economic Area, the United Kingdom and Switzerland it sets no cookies. Its data is not used for ads. A content blocker stops it, and every tool still works."],
      ]
    : []),
  ["The server", "The pages are delivered by Vercel. Like every web server, it receives your IP address and the type of your browser in order to answer."],
];

export default function Page() {
  return (
    <TextPage title="Privacy" intro="The short version: your files stay on your device. The site only counts how often its pages and tools are used.">
      <div className="grid gap-x-12 gap-y-9 md:grid-cols-2">
        {PARTS.map(([name, text]) => (
          <section key={name}>
            <Name as="h2">{name}</Name>
            <Text>{text}</Text>
          </section>
        ))}
        <section>
          <Name as="h2">Questions</Name>
          <Text>
            Write to the author through the{" "}
            <a href={`${SITE_REPO}/issues`} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-p1 underline-offset-4">
              project page on GitHub
            </a>
            . This page was last changed on 30 December 2026.
          </Text>
        </section>
      </div>
    </TextPage>
  );
}
