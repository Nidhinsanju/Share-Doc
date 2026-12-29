import { getSchema, type JSONContent } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { documentExtensions } from "./editor-extensions";
import { badRequest } from "./errors";

const schema = getSchema(documentExtensions);

/** Stored-document cap. Must stay well above MAX_IMPORT_BYTES (2 MB) plus JSON/markup overhead. */
export const MAX_CONTENT_BYTES = 5_000_000;

/** Throws a 400 unless `content` is a well-formed document for our schema. */
export function assertValidContent(content: unknown): JSONContent {
  if (!content || typeof content !== "object" || (content as JSONContent).type !== "doc") {
    throw badRequest("Document content must be a Tiptap JSON document.");
  }
  const size = new TextEncoder().encode(JSON.stringify(content)).byteLength;
  if (size > MAX_CONTENT_BYTES) {
    throw badRequest("Document is too large (max 5 MB).");
  }
  try {
    PMNode.fromJSON(schema, content).check();
  } catch {
    throw badRequest("Document content contains unsupported or malformed elements.");
  }
  return content as JSONContent;
}
