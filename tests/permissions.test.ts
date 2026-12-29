import { describe, expect, it } from "vitest";
import { can, resolveAccess } from "@/lib/permissions";

describe("resolveAccess / can", () => {
  const doc = { ownerId: "owner" };

  it("gives the owner full control regardless of share rows", () => {
    const a = resolveAccess("owner", doc, null);
    expect(a).toBe("owner");
    expect([can.view(a), can.edit(a), can.share(a), can.delete(a)]).toEqual([true, true, true, true]);
  });

  it("lets editors view and edit, but not share or delete", () => {
    const a = resolveAccess("u2", doc, "editor");
    expect([can.view(a), can.edit(a), can.share(a), can.delete(a)]).toEqual([true, true, false, false]);
  });

  it("makes viewers read-only", () => {
    const a = resolveAccess("u2", doc, "viewer");
    expect([can.view(a), can.edit(a), can.share(a), can.delete(a)]).toEqual([true, false, false, false]);
  });

  it("denies everything to users without a share", () => {
    const a = resolveAccess("stranger", doc, undefined);
    expect(a).toBe("none");
    expect([can.view(a), can.edit(a), can.share(a), can.delete(a)]).toEqual([false, false, false, false]);
  });
});
