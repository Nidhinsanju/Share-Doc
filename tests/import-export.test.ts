import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import path from "node:path";
import { convertFileToDocument, DOC_TEXT_ONLY_WARNING, textToHtml, titleFromFilename } from "@/lib/import";
import { documentToMarkdown, exportDocumentMarkdown } from "@/lib/export";
import { AppError } from "@/lib/errors";

const enc = (s: string) => new TextEncoder().encode(s);
const types = (doc: { content?: { type?: string }[] }) => doc.content?.map((n) => n.type);

async function expect400(p: Promise<unknown>, message: RegExp) {
  const err = await p.then(() => null, (e) => e);
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).status).toBe(400);
  expect((err as AppError).message).toMatch(message);
}

/** Builds a minimal but valid .docx in memory. */
async function makeDocx(bodyXml: string) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}</w:body></w:document>`,
  );
  return new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
}

describe("file import", () => {
  it("turns Markdown into structured, formatted content", async () => {
    const md = "# Title\n\nSome **bold**, *italic* text.\n\n- one\n- two\n\n1. first\n2. second\n";
    const { title, content } = await convertFileToDocument({ name: "My_notes.md", bytes: enc(md) });
    expect(title).toBe("My notes");
    expect(types(content)).toEqual(["heading", "paragraph", "bulletList", "orderedList"]);
    const marks = JSON.stringify(content);
    expect(marks).toContain('"bold"');
    expect(marks).toContain('"italic"');
  });

  it("drops HTML the editor can't represent (e.g. scripts)", async () => {
    const { content } = await convertFileToDocument({
      name: "x.md",
      bytes: enc("hello <script>alert(1)</script>\n\n<img src=x onerror=alert(1)>"),
    });
    const json = JSON.stringify(content);
    expect(json).not.toContain("script");
    expect(json).not.toContain("onerror");
    expect(json).toContain("hello");
  });

  it("turns plain text into paragraphs and escapes markup", async () => {
    expect(textToHtml("a\nb\n\n<b>c</b>")).toBe("<p>a<br>b</p><p>&lt;b&gt;c&lt;/b&gt;</p>");
    const { content } = await convertFileToDocument({ name: "plain.txt", bytes: enc("one\r\n\r\ntwo") });
    expect(types(content)).toEqual(["paragraph", "paragraph"]);
  });

  it("imports .docx with headings, bold and underline", async () => {
    const bytes = await makeDocx(
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Report</w:t></w:r></w:p>` +
        `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Important</w:t></w:r>` +
        `<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>Underlined</w:t></w:r></w:p>`,
    );
    const { content } = await convertFileToDocument({ name: "report.docx", bytes });
    expect(types(content)).toEqual(["heading", "paragraph"]);
    expect(JSON.stringify(content)).toContain('"bold"');
    expect(JSON.stringify(content)).toContain('"underline"');
  });

  it("rejects unsupported, empty, oversized and fake files with clear messages", async () => {
    await expect400(convertFileToDocument({ name: "a.pdf", bytes: enc("x") }), /Unsupported file type/);
    await expect400(convertFileToDocument({ name: "a.txt", bytes: new Uint8Array() }), /empty/);
    await expect400(
      convertFileToDocument({ name: "a.txt", bytes: new Uint8Array(2 * 1024 * 1024 + 1).fill(97) }),
      /too large/,
    );
    await expect400(convertFileToDocument({ name: "a.docx", bytes: enc("not a zip") }), /valid \.docx/);
    await expect400(convertFileToDocument({ name: "a.txt", bytes: new Uint8Array([104, 0, 105]) }), /text/);
  });

  it("derives titles from filenames", () => {
    expect(titleFromFilename("Meeting_notes.final.md")).toBe("Meeting notes.final");
    expect(titleFromFilename(".md")).toBe("Imported document");
  });
});

describe("markdown export", () => {
  it("round-trips the supported formatting", async () => {
    const { content } = await convertFileToDocument({
      name: "x.md",
      bytes: enc("## Plan\n\n**bold** and *it*\n\n- a\n- b\n\n1. c\n"),
    });
    const md = documentToMarkdown(content);
    expect(md).toContain("## Plan");
    expect(md).toContain("**bold**");
    expect(md).toContain("*it*");
    // tight lists: "- a\n- b", no blank lines or padding between items
    expect(md).toContain("- a\n- b");
    expect(md).toMatch(/^1\. c$/m);
  });

  it("adds the title only when the document doesn't start with a heading", () => {
    const para = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] };
    const head = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "H" }] }] };
    expect(exportDocumentMarkdown("My title", para)).toBe("# My title\n\nx\n");
    expect(exportDocumentMarkdown("My title", head)).toBe("# H\n");
  });
});

describe("import size limits", () => {
  it("accepts a text file right at the 2 MB import limit (stored-content cap is higher)", async () => {
    const { content } = await convertFileToDocument({ name: "big.txt", bytes: new Uint8Array(2 * 1024 * 1024).fill(97) });
    expect(content.content?.[0]?.type).toBe("paragraph");
  });
});

describe("legacy .doc import", () => {
  const sample = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, "..", "samples", name)));

  it("imports a real Word 97 .doc as paragraphs and warns that formatting is not kept", async () => {
    const { title, content, warnings } = await convertFileToDocument({ name: "project-brief.doc", bytes: sample("project-brief.doc") });
    expect(title).toBe("project-brief");
    const paragraphs = content.content?.map((n) => n.content?.[0]?.text);
    expect(paragraphs).toEqual([
      "Project brief",
      "Owner: Priya - status: on track. Café, naïve, 日本語 ✓",
      "Goals",
      "Ship the editor",
      "Make sharing obvious",
      "Timeline",
      "Design",
      "Build",
      "Launch",
      "Final paragraph.",
    ]);
    expect(warnings).toEqual([DOC_TEXT_ONLY_WARNING]);
  });

  it("detects Word files by content: renamed .docx→.doc keeps formatting, .doc→.docx still imports", async () => {
    const docxAsDoc = await convertFileToDocument({ name: "renamed.doc", bytes: sample("quarterly-report.docx") });
    expect(types(docxAsDoc.content)).toEqual(["heading", "paragraph", "paragraph", "heading", "paragraph"]);
    expect(docxAsDoc.warnings).toEqual([]);
    const docAsDocx = await convertFileToDocument({ name: "renamed.docx", bytes: sample("quarterly-report.doc") });
    expect(JSON.stringify(docAsDocx.content)).toContain("Revenue grew this quarter.");
    expect(docAsDocx.warnings).toEqual([DOC_TEXT_ONLY_WARNING]);
  });

  it("rejects fake or unreadable .doc files with a helpful message", async () => {
    await expect400(convertFileToDocument({ name: "fake.doc", bytes: enc("plain text pretending") }), /valid \.doc file/);
    const oleGarbage = new Uint8Array(4096);
    oleGarbage.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect400(convertFileToDocument({ name: "broken.doc", bytes: oleGarbage }), /Couldn't read this \.doc file/);
  });

  it("other formats get no warning", async () => {
    expect((await convertFileToDocument({ name: "a.md", bytes: enc("# a") })).warnings).toEqual([]);
  });
});
