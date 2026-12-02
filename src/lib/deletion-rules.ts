type Actor = { userId: string; workspaceId: string; role: string };
type OwnedItem = { user_id: string; workspace_id: string };

export function canManageMedia(actor: Actor | null | undefined, item: OwnedItem) {
  return !!actor && actor.workspaceId === item.workspace_id &&
    (actor.userId === item.user_id || actor.role === "admin" || actor.role === "editor");
}

// Pending approval is represented by a draft post with approval_status=pending.
export function canDeletePost(actor: Actor | null | undefined, post: OwnedItem & { status: string }) {
  return canManageMedia(actor, post) &&
    (actor?.role === "admin" || actor?.role === "editor" || post.status === "draft");
}