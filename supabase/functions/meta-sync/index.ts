// meta-sync: renova o token e atualiza perfil, permissões e validade de uma conta conectada.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { requireManager } from "../_shared/link-rules.ts";
import { GRAPH, IG_GRAPH, metaEnv } from "../_shared/meta.ts";
import { recordFollowers } from "../_shared/followers.ts";

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = z.object({ accountId: z.string().uuid() }).parse(await readBody(req));

  const { data: acc } = await supabase
    .from("instagram_accounts")
    .select("id, workspace_id, instagram_user_id, auth_provider")
    .eq("id", data.accountId)
    .maybeSingle();
  if (!acc?.instagram_user_id) throw new Error("Conta não encontrada.");
  await requireManager(supabase, acc.workspace_id, userId, "Somente administradores e gestores podem atualizar conexões.");

  const isIg = acc.auth_provider === "instagram";
  const { data: secret } = await admin
    .from("instagram_account_secrets")
    .select("access_token")
    .eq("account_id", acc.id)
    .maybeSingle();
  if (!secret?.access_token) {
    await admin.from("instagram_accounts").update({ connection_status: "disconnected" }).eq("id", acc.id);
    return { ok: false, message: "Conta sem autorização. Use Reconectar." };
  }

  let token = secret.access_token as string;
  let igExpires: string | undefined;
  if (isIg) {
    // Renova o token longo do Instagram (mais 60 dias).
    const rf = await fetch(
      `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`,
    );
    const rj = (await rf.json()) as { access_token?: string; expires_in?: number };
    if (rj.access_token) {
      token = rj.access_token;
      await admin
        .from("instagram_account_secrets")
        .update({ access_token: token, updated_at: new Date().toISOString() })
        .eq("account_id", acc.id);
      if (rj.expires_in) igExpires = new Date(Date.now() + rj.expires_in * 1000).toISOString();
    }
  }

  const r = await fetch(
    `${isIg ? `${IG_GRAPH}/me` : `${GRAPH}/${acc.instagram_user_id}`}?fields=username,name,profile_picture_url,followers_count,media_count&access_token=${token}`,
  );
  const prof = (await r.json()) as {
    username?: string;
    name?: string;
    profile_picture_url?: string;
    followers_count?: number;
    media_count?: number;
    error?: { code?: number; message?: string };
  };
  if (!r.ok || prof.error) {
    const expired = prof.error?.code === 190;
    await admin
      .from("instagram_accounts")
      .update({ connection_status: expired ? "expired" : "error", last_sync_at: new Date().toISOString() })
      .eq("id", acc.id);
    return { ok: false, message: expired ? "Token expirado. Use Reconectar." : (prof.error?.message ?? "Erro na API da Meta.") };
  }

  const update: Record<string, unknown> = {
    ...(prof.username ? { username: prof.username } : {}),
    name: prof.name ?? null,
    profile_picture: prof.profile_picture_url ?? null,
    connection_status: "connected",
    last_sync_at: new Date().toISOString(),
    ...(typeof prof.followers_count === "number" ? { followers_count: prof.followers_count } : {}),
    ...(typeof prof.media_count === "number" ? { media_count: prof.media_count } : {}),
  };
  if (igExpires) update.token_expires_at = igExpires;
  if (typeof prof.followers_count === "number") await recordFollowers(admin, acc.id, prof.followers_count);
  if (isIg) {
    // Métricas dos últimos 28 dias (instagram_business_manage_insights). Sem o escopo, só ignora.
    const until = Math.floor(Date.now() / 1000);
    const since = until - 28 * 86_400;
    const ir = await fetch(
      `${IG_GRAPH}/${acc.instagram_user_id}/insights?metric=reach,accounts_engaged,total_interactions,profile_views&period=day&metric_type=total_value&since=${since}&until=${until}&access_token=${token}`,
    );
    const ij = (await ir.json().catch(() => ({}))) as {
      data?: Array<{ name: string; total_value?: { value?: number } }>;
      error?: { message?: string };
    };
    if (ir.ok && ij.data) {
      const insights: Record<string, number> = {};
      for (const m of ij.data) if (typeof m.total_value?.value === "number") insights[m.name] = m.total_value.value;
      update.insights = { period_days: 28, ...insights };
      update.insights_updated_at = new Date().toISOString();
    } else {
      console.warn("[meta-sync] insights indisponíveis:", ij.error?.message ?? ir.status);
    }
  }
  if (!isIg) {
    try {
      const { appId, appSecret } = metaEnv();
      const dbg = await fetch(`${GRAPH}/debug_token?input_token=${token}&access_token=${appId}|${appSecret}`);
      const dj = (await dbg.json()) as { data?: { expires_at?: number; scopes?: string[] } };
      if (dj.data?.scopes) update.permissions = dj.data.scopes;
      if (dj.data?.expires_at) update.token_expires_at = new Date(dj.data.expires_at * 1000).toISOString();
    } catch {
      /* sem credenciais do app legado: mantém dados anteriores */
    }
  }
  await admin.from("instagram_accounts").update(update).eq("id", acc.id);
  return { ok: true, message: "Conexão atualizada" };
});
