// google-auth: gera a URL de autorização do Google Agenda para o workspace (somente administradores).
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { appUrl } from "../_shared/tokens.ts";
import { newNonce, signState, STATE_TTL_MS } from "../_shared/meta.ts";
import { buildGoogleAuthorizeUrl, googleEnv } from "../_shared/google.ts";

const Input = z.object({ workspaceId: z.string().uuid(), origin: z.string().url().optional() });

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = Input.parse(await readBody(req));

  const { data: member } = await supabase
    .from("workspace_members")
    .select("role, status")
    .eq("workspace_id", data.workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (member?.role !== "admin" || member.status !== "active") {
    throw new Error("Apenas administradores podem conectar o Google Agenda.");
  }

  let env: ReturnType<typeof googleEnv>;
  try {
    env = googleEnv();
  } catch (e) {
    return { url: null, error: (e as Error).message, redirectTo: null };
  }

  // O retorno do OAuth volta para APP_URL; o início precisa ocorrer lá (sessão no localStorage dessa origem).
  const official = appUrl();
  if (data.origin && new URL(data.origin).origin !== official) {
    return { url: null, error: null, redirectTo: `${official}/configuracoes?tab=integrations` };
  }

  const nonce = newNonce();
  const { error } = await admin.from("google_oauth_states").insert({
    nonce,
    workspace_id: data.workspaceId,
    user_id: userId,
    expires_at: new Date(Date.now() + STATE_TTL_MS).toISOString(),
  });
  if (error) return { url: null, error: "Não foi possível iniciar a conexão.", redirectTo: null };

  return { url: buildGoogleAuthorizeUrl(env, await signState(nonce, env.clientSecret)), error: null, redirectTo: null };
});
