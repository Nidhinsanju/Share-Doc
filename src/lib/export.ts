import { generateHTML } from "@tiptap/html/server";
import type { JSONContent } from "@tiptap/core";
import TurndownService from "turndown";
import { documentExtensions } from "./editor-extensions";

const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*" });
// Markdown has no underline; keep it as inline HTML so it isn't silently lost.
turndown.addRule("underline", { filter: ["u"], replacement: (content) => `<u>${content}</u>` });
turndown.addRule("strike", { filter: ["s", "del"], replacement: (content) => `~~${content}~~` });
// Tiptap wraps list item text in <p>; the default rule turns that into loose, padded lists.
turndown.addRule("tightListItem", {
  filter: "li",
  replacement(content, node, options) {
    const parent = node.parentNode as HTMLElement;
    let prefix = `${options.bulletListMarker} `;
    if (parent.nodeName === "OL") {
      const start = Number(parent.getAttribute("start") ?? 1);
      prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
    }
    const body = content
      .replace(/^\n+|\n+$/g, "")
      .replace(/\n{2,}/g, "\n")
      .replace(/\n/g, `\n${" ".repeat(prefix.length)}`);
    return prefix + body + (node.nextSibling ? "\n" : "");
  },
});

export function documentToMarkdown(content: JSONContent) {
  return turndown.turndown(generateHTML(content, documentExtensions)).trim();
}

/** Full export: adds the title as a heading unless the document already starts with one. */
export function exportDocumentMarkdown(title: string, content: JSONContent) {
  const body = documentToMarkdown(content);
  const startsWithHeading = content.content?.[0]?.type === "heading";
  return `${startsWithHeading ? "" : `# ${title}\n\n`}${body}\n`;
}
