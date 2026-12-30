"use client";
// The text below a tool cannot take files. It scrolls up to the start screen when one is dragged over it.
const hasFiles = (event) => event.dataTransfer.types.includes("Files");

export default function BackToStage({ children, ...rest }) {
  return (
    <section
      {...rest}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.currentTarget.closest("main").scrollTo({ top: 0 });
        window.scrollTo({ top: 0 });
      }}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDrop={(e) => hasFiles(e) && e.preventDefault()}
    >
      {children}
    </section>
  );
}
