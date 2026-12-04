// google-calendar: status, sincronização manual e desconexão do Google Agenda (somente administradores).
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { GoogleAuthRevoked, googleEnv, syncWorkspace } from "../_shared/google.ts";

const Input = z.object({ workspaceId: z.string().uuid(), action: z.enum(["status", "sync", "disconnect"]) });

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
    throw new Error("Apenas administradores podem gerenciar o Google Agenda.");
  }

  if (data.action === "sync") {
    try {
      const r = await syncWorkspace(admin, data.workspaceId);
      return { ok: true, ...r };
    } catch (e) {
      if (e instanceof GoogleAuthRevoked) return { ok: false, error: e.message };
      throw e;
    }
  }

  if (data.action === "disconnect") {
    const { data: s } = await admin
      .from("google_calendar_secrets")
      .select("refresh_token")
      .eq("workspace_id", data.workspaceId)
      .maybeSingle();
    // Revoga a autorização no Google (afeta só este app). Falha aqui não impede a desconexão local.
    if (s?.refresh_token) {
      const r = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        body: new URLSearchParams({ token: s.refresh_token as string }),
      }).catch(() => null);
      if (!r?.ok) console.warn("[google-calendar] revogação no Google falhou:", r?.status);
    }
    await admin.from("google_calendar_secrets").delete().eq("workspace_id", data.workspaceId);
    await admin.from("google_calendar_events").delete().eq("workspace_id", data.workspaceId);
    await admin.from("google_calendar_connections").delete().eq("workspace_id", data.workspaceId);
    return { ok: true };
  }

  let configured = true;
  let redirectUri: string | null = null;
  try {
    redirectUri = googleEnv().redirectUri;
  } catch {
    configured = false;
  }
  const { data: conn } = await admin
    .from("google_calendar_connections")
    .select("google_email, calendar_name, status, last_error, last_sync_at, connected_at")
    .eq("workspace_id", data.workspaceId)
    .maybeSingle();
  const { count } = conn
    ? await admin
        .from("google_calendar_events")
        .select("post_id", { count: "exact", head: true })
        .eq("workspace_id", data.workspaceId)
    : { count: 0 };
  return { configured, redirectUri, connection: conn ? { ...conn, events: count ?? 0 } : null };
});
