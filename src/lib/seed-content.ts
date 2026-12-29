import type { JSONContent } from "@tiptap/core";

export const emptyDoc: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

const text = (t: string, marks?: string[]): JSONContent => ({
  type: "text",
  text: t,
  ...(marks ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const li = (t: string): JSONContent => ({ type: "listItem", content: [p(text(t))] });

export const welcomeDoc: JSONContent = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [text("Team kickoff notes")] },
    p(
      text("This document is owned by "),
      text("Alice", ["bold"]),
      text(". It is shared with Bob as an "),
      text("editor", ["italic"]),
      text(" and with Carol as a "),
      text("viewer", ["underline"]),
      text("."),
    ),
    { type: "heading", attrs: { level: 2 }, content: [text("Goals")] },
    {
      type: "bulletList",
      content: [li("Ship a usable editor"), li("Make sharing obvious"), li("Keep scope tight")],
    },
    { type: "heading", attrs: { level: 2 }, content: [text("Next steps")] },
    {
      type: "orderedList",
      attrs: { start: 1 },
      content: [li("Log in as Bob and edit this doc"), li("Log in as Carol and confirm it is read-only")],
    },
  ],
};
