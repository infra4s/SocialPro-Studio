// Regras de vínculo de uma conta IG autorizada a um cliente (função pura).
export type ExistingLink = {
  id: string;
  workspace_id: string;
  client_id: string | null;
  clientName?: string | null;
  auth_provider?: string | null;
};

/**
 * Cada tipo de login tem o seu próprio card na equipe: só renova o registro do mesmo login.
 * Registros de outras equipes continuam valendo para a recusa, qualquer que seja o login.
 */
export function relevantLinks<T extends ExistingLink>(workspaceId: string, provider: string, existing: T[]): T[] {
  return existing.filter((e) => e.workspace_id !== workspaceId || (e.auth_provider ?? "facebook") === provider);
}

export type LinkDecision =
  | { action: "insert" }
  | { action: "refresh"; accountId: string }
  | { action: "refresh_keep_client"; accountId: string; clientName: string | null }
  | { action: "reject_other_workspace" };

export function decideLink(workspaceId: string, clientId: string, existing: ExistingLink[]): LinkDecision {
  const same = existing.find((e) => e.workspace_id === workspaceId);
  if (same) {
    if (!same.client_id || same.client_id === clientId) return { action: "refresh", accountId: same.id };
    return { action: "refresh_keep_client", accountId: same.id, clientName: same.clientName ?? null };
  }
  if (existing.some((e) => e.workspace_id !== workspaceId)) return { action: "reject_other_workspace" };
  return { action: "insert" };
}

export type PendingAccount = {
  instagram_user_id: string;
  username: string;
  name: string | null;
  profile_picture: string | null;
  facebook_page_id: string | null;
  facebook_page_name: string | null;
};

/** Carrega a autorização pendente (somente do próprio usuário e ainda válida). */
// deno-lint-ignore no-explicit-any
export async function loadPending(admin: any, nonce: string, userId: string) {
  const { data } = await admin
    .from("meta_pending_connections")
    .select("*")
    .eq("nonce", nonce)
    .eq("user_id", userId)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return data as
    | {
        nonce: string;
        workspace_id: string;
        client_id: string;
        user_token: string;
        token_expires_at: string | null;
        permissions: string[] | null;
        auth_provider: string;
        accounts: PendingAccount[];
      }
    | null;
}

/** Exige papel admin/editor ativo no workspace. */
// deno-lint-ignore no-explicit-any
export async function requireManager(supabase: any, workspaceId: string, userId: string, message: string) {
  const { data } = await supabase
    .from("workspace_members")
    .select("role, status")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (data?.status !== "active" || !["admin", "editor"].includes(data.role)) throw new Error(message);
}
