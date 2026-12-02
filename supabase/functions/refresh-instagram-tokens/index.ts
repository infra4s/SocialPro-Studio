// refresh-instagram-tokens: renova os tokens longos do Instagram Login antes de expirarem.
// Chamado diariamente pelo agendador (pg_cron + pg_net) com Authorization: Bearer <CRON_SECRET>.
// A Meta só renova tokens válidos com pelo menos 24 h de idade; cada renovação vale mais 60 dias.
import { HttpError, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { cronAuthorized } from "../_shared/cron.ts";

const RENEW_WINDOW_DAYS = 15;
const MIN_TOKEN_AGE_MS = 24 * 60 * 60 * 1000;
const BATCH = 50;

serve(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
  if (!(await cronAuthorized(req))) throw new HttpError(401, "Unauthorized");

  const admin = adminClient();
  const limit = new Date(Date.now() + RENEW_WINDOW_DAYS * 86_400_000).toISOString();
  const { data: accounts, error } = await admin
    .from("instagram_accounts")
    .select("id, username, token_expires_at")
    .eq("auth_provider", "instagram")
    .eq("connection_status", "connected")
    .or(`token_expires_at.is.null,token_expires_at.lte.${limit}`)
    .order("token_expires_at", { ascending: true, nullsFirst: true })
    .limit(BATCH);
  if (error) throw new HttpError(500, error.message);

  const results: Array<{ id: string; username: string | null; result: string }> = [];
  for (const acc of accounts ?? []) {
    const { data: secret } = await admin
      .from("instagram_account_secrets")
      .select("access_token, updated_at")
      .eq("account_id", acc.id)
      .maybeSingle();
    if (!secret?.access_token) {
      results.push({ id: acc.id, username: acc.username, result: "sem_token" });
      continue;
    }
    if (secret.updated_at && Date.now() - new Date(secret.updated_at).getTime() < MIN_TOKEN_AGE_MS) {
      results.push({ id: acc.id, username: acc.username, result: "recente" });
      continue;
    }

    const res = await fetch(
      `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(secret.access_token)}`,
    );
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: { code?: number; message?: string };
    };

    if (body.access_token) {
      const now = new Date().toISOString();
      await admin
        .from("instagram_account_secrets")
        .update({ access_token: body.access_token, updated_at: now })
        .eq("account_id", acc.id);
      await admin
        .from("instagram_accounts")
        .update({
          token_expires_at: body.expires_in ? new Date(Date.now() + body.expires_in * 1000).toISOString() : null,
          last_sync_at: now,
        })
        .eq("id", acc.id);
      results.push({ id: acc.id, username: acc.username, result: "renovado" });
      continue;
    }

    // Token inválido/expirado (OAuthException 190): a conta precisa ser reconectada.
    const expired = body.error?.code === 190;
    console.error(`[refresh-instagram-tokens] ${acc.username ?? acc.id}`, res.status, body.error?.message ?? "");
    if (expired) await admin.from("instagram_accounts").update({ connection_status: "expired" }).eq("id", acc.id);
    results.push({ id: acc.id, username: acc.username, result: expired ? "expirado" : `erro_${res.status}` });
  }

  return { checked: results.length, results };
});
