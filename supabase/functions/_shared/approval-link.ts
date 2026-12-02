// Resolve um link público de aprovação externa a partir do token.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { sha256Hex } from "./tokens.ts";

export async function resolveLink(admin: SupabaseClient, token: string) {
  const { data: link } = await admin
    .from("client_approval_links")
    .select("id, client_id, workspace_id, created_by, revoked_at, clients(name, logo_url)")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (!link || link.revoked_at) return null;
  return link as {
    id: string;
    client_id: string;
    workspace_id: string;
    created_by: string;
    clients: { name?: string; logo_url?: string | null } | null;
  };
}
