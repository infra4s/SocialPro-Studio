// meta-auth: gera a URL de autorização (Login do Instagram ou do Facebook) para um cliente do workspace.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { appUrl } from "../_shared/tokens.ts";
import {
  buildFbAuthorizeUrl,
  buildIgAuthorizeUrl,
  fbEnv,
  igEnv,
  newNonce,
  signState,
  STATE_TTL_MS,
} from "../_shared/meta.ts";

const Input = z.object({
  workspaceId: z.string().uuid(),
  clientId: z.string().uuid(),
  origin: z.string().url().optional(),
  provider: z.enum(["instagram", "facebook"]).default("instagram"),
});

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = Input.parse(await readBody(req));

  const { data: member } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", data.workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member || member.role === "viewer") throw new Error("Sem permissão para conectar contas.");

  const { data: client } = await supabase
    .from("clients")
    .select("id")
    .eq("id", data.clientId)
    .eq("workspace_id", data.workspaceId)
    .maybeSingle();
  if (!client) throw new Error("Cliente não encontrado neste workspace.");

  let build: (state: string) => string;
  let secret: string;
  try {
    if (data.provider === "facebook") {
      const env = fbEnv();
      secret = env.appSecret;
      build = (state) => buildFbAuthorizeUrl(env, state);
    } else {
      const env = igEnv();
      secret = env.appSecret;
      build = (state) => buildIgAuthorizeUrl(env.appId, env.redirectUri, state);
    }
  } catch (e) {
    return { url: null, error: (e as Error).message, redirectTo: null };
  }

  // Trava de domínio: o retorno do OAuth volta para APP_URL; o início precisa ocorrer lá
  // (a sessão do Supabase fica no localStorage dessa origem).
  const official = appUrl();
  if (data.origin && new URL(data.origin).origin !== official) {
    return { url: null, error: null, redirectTo: `${official}/contas` };
  }

  const nonce = newNonce();
  const { error: stErr } = await admin.from("meta_oauth_states").insert({
    nonce,
    workspace_id: data.workspaceId,
    client_id: data.clientId,
    user_id: userId,
    expires_at: new Date(Date.now() + STATE_TTL_MS).toISOString(),
  });
  if (stErr) return { url: null, error: "Não foi possível iniciar a conexão.", redirectTo: null };

  return { url: build(await signState(nonce, secret)), error: null, redirectTo: null };
});
