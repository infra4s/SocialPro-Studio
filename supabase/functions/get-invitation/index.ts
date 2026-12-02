// get-invitation: (público, por token) informações mínimas do convite para a página de aceite.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { isTokenShape, ROLE_LABEL, sha256Hex } from "../_shared/tokens.ts";

serve(async (req) => {
  const data = z.object({ token: z.string().refine(isTokenShape, "invalid token") }).parse(await readBody(req));
  const admin = adminClient();
  const { data: inv } = await admin
    .from("workspace_invitations")
    .select("email, role, expires_at, accepted_at, revoked_at, workspaces(name)")
    .eq("token_hash", await sha256Hex(data.token))
    .maybeSingle();
  if (!inv || inv.revoked_at) return { ok: false, reason: "Convite inválido ou cancelado." };
  if (!inv.accepted_at && new Date(inv.expires_at) < new Date()) {
    return { ok: false, reason: "Este convite expirou. Peça um novo ao administrador." };
  }
  return {
    ok: true,
    email: inv.email,
    role: ROLE_LABEL[inv.role] ?? inv.role,
    organization: (inv.workspaces as { name?: string } | null)?.name ?? "Organização",
    accepted: !!inv.accepted_at,
  };
});
