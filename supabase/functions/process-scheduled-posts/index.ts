// process-scheduled-posts: publica as publicações cujo horário chegou.
// Chamado pelo agendador (pg_cron + pg_net) com o header Authorization: Bearer <CRON_SECRET>.
import { HttpError, serve } from "../_shared/http.ts";
import { adminClient, env } from "../_shared/supabase.ts";
import { claimPost, publishPost } from "../_shared/meta.ts";

async function digest(v: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
}

async function authorized(req: Request): Promise<boolean> {
  const secret = env("CRON_SECRET");
  const m = /^Bearer ([^\s,]+)$/.exec(req.headers.get("Authorization") ?? "");
  if (!m) return false;
  // Comparação em tempo constante sobre os digests (mesmo tamanho).
  const [a, b] = await Promise.all([digest(m[1]!), digest(secret)]);
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i]! ^ b[i]!;
  return r === 0;
}

serve(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
  if (!(await authorized(req))) throw new HttpError(401, "Unauthorized");

  const admin = adminClient();
  const { data: due, error } = await admin
    .from("posts")
    .select("id")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at")
    .limit(10);
  if (error) throw new HttpError(500, error.message);

  const results = [];
  for (const p of due ?? []) {
    if (await claimPost(admin, p.id)) results.push(await publishPost(admin, p.id));
  }
  return { processed: results.length, results };
});
