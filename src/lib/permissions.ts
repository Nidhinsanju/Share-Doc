/**
 * Access rules, kept pure so they are trivial to test and reason about.
 *
 *            view  edit  rename  share/unshare  delete
 *   owner     ✓     ✓      ✓          ✓           ✓
 *   editor    ✓     ✓      ✓          –           –
 *   viewer    ✓     –      –          –           –
 *   none      –     –      –          –           –
 */

export type ShareRole = "viewer" | "editor";
export type AccessLevel = "owner" | ShareRole | "none";

export function resolveAccess(
  userId: string,
  doc: { ownerId: string },
  shareRole: ShareRole | null | undefined,
): AccessLevel {
  if (doc.ownerId === userId) return "owner";
  return shareRole ?? "none";
}

export const can = {
  view: (a: AccessLevel) => a !== "none",
  edit: (a: AccessLevel) => a === "owner" || a === "editor",
  share: (a: AccessLevel) => a === "owner",
  delete: (a: AccessLevel) => a === "owner",
};
