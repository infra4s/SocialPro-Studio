// google-calendar-sync: job (pg_cron) que alinha a agenda do Google de cada workspace conectado.
import { adminClient } from "../_shared/supabase.ts";
import { cronAuthorized } from "../_shared/cron.ts";
import { json } from "../_shared/http.ts";
import { syncWorkspace } from "../_shared/google.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST" || !(await cronAuthorized(req))) return json({ error: "Não autorizado." }, 401);
  const admin = adminClient();
  const { data: conns } = await admin
    .from("google_calendar_connections")
    .select("workspace_id")
    .eq("status", "connected");
  const results: Record<string, unknown> = {};
  for (const c of conns ?? []) {
    const id = c.workspace_id as string;
    try {
      results[id] = await syncWorkspace(admin, id);
    } catch (e) {
      results[id] = { error: (e as Error).message };
    }
  }
  return json({ checked: conns?.length ?? 0, results });
});
