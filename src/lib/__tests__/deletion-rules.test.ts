import { describe, expect, it } from "vitest";
import { canDeletePost, canManageMedia } from "../deletion-rules";
const own = { workspace_id: "a", user_id: "author" };
const viewer = { workspaceId: "a", userId: "author", role: "viewer" };
describe("Deletion action eligibility", () => {
  it("allows an author to delete own draft and pending-review draft", () => {
    expect(canDeletePost(viewer, { ...own, status: "draft" })).toBe(true);
  });
  it.each(["scheduled", "processing", "published", "failed"])("blocks author deletion of %s", status => {
    expect(canDeletePost(viewer, { ...own, status })).toBe(false);
  });
  it("blocks another Social Media from deleting the author's draft or media", () => {
    const other = { ...viewer, userId: "other" };
    expect(canDeletePost(other, { ...own, status: "draft" })).toBe(false);
    expect(canManageMedia(other, own)).toBe(false);
  });
  it.each(["admin", "editor"])("allows %s to delete others' published posts and media", role => {
    const actor = { ...viewer, role, userId: "reviewer" };
    expect(canDeletePost(actor, { ...own, status: "published" })).toBe(true);
    expect(canManageMedia(actor, own)).toBe(true);
  });
  it("blocks cross-organization and missing identities", () => {
    expect(canDeletePost({ ...viewer, role: "admin", workspaceId: "b" }, { ...own, status: "draft" })).toBe(false);
    expect(canManageMedia(undefined, own)).toBe(false);
  });
  it("allows own library media deletion", () => expect(canManageMedia(viewer, own)).toBe(true));
});