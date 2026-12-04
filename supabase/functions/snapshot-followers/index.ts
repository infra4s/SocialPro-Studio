// snapshot-followers: grava o total de seguidores do dia de cada conta conectada.
// Chamado diariamente pelo agendador (pg_cron + pg_net) com Authorization: Bearer <CRON_SECRET>.
import { HttpError, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { cronAuthorized } from "../_shared/cron.ts";
import { GRAPH, IG_GRAPH } from "../_shared/meta.ts";
import { recordFollowers } from "../_shared/followers.ts";

serve(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
  if (!(await cronAuthorized(req))) throw new HttpError(401, "Unauthorized");

  const admin = adminClient();
  const { data: accounts, error } = await admin
    .from("instagram_accounts")
    .select("id, username, instagram_user_id, auth_provider")
    .eq("connection_status", "connected")
    .not("instagram_user_id", "is", null);
  if (error) throw new HttpError(500, error.message);

  const results: Array<{ username: string | null; result: string }> = [];
  for (const acc of accounts ?? []) {
    const { data: secret } = await admin
      .from("instagram_account_secrets")
      .select("access_token")
      .eq("account_id", acc.id)
      .maybeSingle();
    if (!secret?.access_token) {
      results.push({ username: acc.username, result: "sem_token" });
      continue;
    }
    const url =
      acc.auth_provider === "instagram"
        ? `${IG_GRAPH}/me?fields=followers_count`
        : `${GRAPH}/${acc.instagram_user_id}?fields=followers_count`;
    const r = await fetch(`${url}&access_token=${encodeURIComponent(secret.access_token)}`);
    const j = (await r.json().catch(() => ({}))) as { followers_count?: number; error?: { message?: string } };
    if (!r.ok || typeof j.followers_count !== "number") {
      console.warn(`[snapshot-followers] ${acc.username ?? acc.id}`, j.error?.message ?? r.status);
      results.push({ username: acc.username, result: `erro_${r.status}` });
      continue;
    }
    await recordFollowers(admin, acc.id, j.followers_count);
    await admin.from("instagram_accounts").update({ followers_count: j.followers_count }).eq("id", acc.id);
    results.push({ username: acc.username, result: "ok" });
  }
  return { checked: results.length, results };
});
