import { generateJSON } from "@tiptap/html/server";
import type { JSONContent } from "@tiptap/core";
import mammoth from "mammoth";
import { marked } from "marked";
import { documentExtensions } from "./editor-extensions";
import { MAX_CONTENT_BYTES } from "./editor-schema";
import { badRequest } from "./errors";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const SUPPORTED_IMPORT_EXTENSIONS = [".txt", ".md", ".markdown", ".docx", ".doc"] as const;
export const SUPPORTED_IMPORT_LABEL = ".txt, .md, .docx or .doc";

/** Shown after importing a legacy .doc: we can read its text, not its formatting. */
export const DOC_TEXT_ONLY_WARNING =
  "Imported as plain text: .doc files keep their text and paragraphs, but not headings, bold, lists or other " +
  "formatting. To keep formatting, open the file in Word and save it as .docx, then import that.";

// Word 97–2003 (.doc) files are OLE compound files; .docx files are zip archives.
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const isOleFile = (b: Uint8Array) => OLE_SIGNATURE.every((byte, i) => b[i] === byte);
const isZipFile = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;

function extensionOf(filename: string) {
  const i = filename.lastIndexOf(".");
  return i === -1 ? "" : filename.slice(i).toLowerCase();
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Plain text: blank lines separate paragraphs; single newlines become line breaks. */
export function textToHtml(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .filter((block) => block.trim().length > 0)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function titleFromFilename(filename: string) {
  const ext = extensionOf(filename);
  const base = (ext ? filename.slice(0, -ext.length) : filename).replace(/[_]+/g, " ").trim();
  return (base || "Imported document").slice(0, 200);
}

async function docxToHtml(bytes: Uint8Array) {
  try {
    const result = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes) },
      { styleMap: ["u => u"] }, // mammoth ignores underline unless it is mapped explicitly
    );
    return result.value;
  } catch {
    throw badRequest("Couldn't read this Word file. It may be corrupted.");
  }
}

/** Legacy binary .doc: text and paragraph breaks only (no pure-JS reader keeps formatting). */
async function docToHtml(bytes: Uint8Array) {
  let body: string;
  try {
    const { default: WordExtractor } = await import("word-extractor");
    const doc = await new WordExtractor().extract(Buffer.from(bytes));
    body = doc.getBody();
  } catch {
    throw badRequest(
      "Couldn't read this .doc file. It may be corrupted, password-protected, or not a Word document. " +
        "Try saving it as .docx in Word.",
    );
  }
  return body
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "") // stray control characters from the binary format
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

export interface ImportResult {
  title: string;
  content: JSONContent;
  /** Non-fatal notes for the user, e.g. that formatting couldn't be kept. */
  warnings: string[];
}

/**
 * Converts an uploaded file into a document. Everything goes through HTML and then
 * through the editor schema, so anything we can't represent (scripts, images, tables)
 * is dropped rather than stored.
 *
 * Word files are recognised by their content, not just their name: a .docx that was
 * renamed to .doc (or the reverse) still imports correctly.
 */
export async function convertFileToDocument(file: { name: string; bytes: Uint8Array }): Promise<ImportResult> {
  const ext = extensionOf(file.name);
  if (!(SUPPORTED_IMPORT_EXTENSIONS as readonly string[]).includes(ext)) {
    throw badRequest(`Unsupported file type "${ext || "none"}". Upload a ${SUPPORTED_IMPORT_LABEL} file.`);
  }
  if (file.bytes.byteLength === 0) throw badRequest("The file is empty.");
  if (file.bytes.byteLength > MAX_IMPORT_BYTES) throw badRequest("File is too large (max 2 MB).");

  const warnings: string[] = [];
  let html: string;
  if (ext === ".docx" || ext === ".doc") {
    if (isZipFile(file.bytes)) {
      html = await docxToHtml(file.bytes);
    } else if (isOleFile(file.bytes)) {
      html = await docToHtml(file.bytes);
      warnings.push(DOC_TEXT_ONLY_WARNING);
    } else {
      throw badRequest(`This doesn't look like a valid ${ext} file.`);
    }
  } else {
    const text = new TextDecoder("utf-8").decode(file.bytes);
    if (text.includes("\u0000")) throw badRequest("This file doesn't look like text.");
    html = ext === ".txt" ? textToHtml(text) : (marked.parse(text, { async: false, gfm: true }) as string);
  }

  const content = generateJSON(html || "<p></p>", documentExtensions) as JSONContent;
  if (!content.content || content.content.length === 0) content.content = [{ type: "paragraph" }];
  if (new TextEncoder().encode(JSON.stringify(content)).byteLength > MAX_CONTENT_BYTES) {
    throw badRequest("This file has more content than one document can hold. Split it into smaller files.");
  }
  return { title: titleFromFilename(file.name), content, warnings };
}
