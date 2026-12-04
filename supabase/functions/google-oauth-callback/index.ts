// google-oauth-callback: retorno da autorização do Google (GOOGLE_REDIRECT_URI aponta para cá).
// Valida o state, troca o code por tokens, cria (ou reaproveita) a agenda "4Scale Social" e faz a
// primeira sincronização. Cada resultado volta para APP_URL/configuracoes?tab=integrations&google=<código>.
import { adminClient } from "../_shared/supabase.ts";
import { appUrl } from "../_shared/tokens.ts";
import { verifyState } from "../_shared/meta.ts";
import { gcal, googleEnv, syncWorkspace } from "../_shared/google.ts";

Deno.serve(async (req) => {
  const back = (code: string) =>
    new Response(null, {
      status: 302,
      headers: { Location: new URL(`/configuracoes?tab=integrations&google=${code}`, appUrl()).toString() },
    });
  const fail = (code: string, detail?: unknown) => {
    console.error(`[google-callback] ${code}`, detail ?? "");
    return back(code);
  };

  try {
    let env: ReturnType<typeof googleEnv>;
    try {
      env = googleEnv();
    } catch {
      return back("not_configured");
    }
    const sp = new URL(req.url).searchParams;
    if (sp.get("error")) return fail(sp.get("error") === "access_denied" ? "cancelled" : "error", sp.get("error"));
    const code = sp.get("code");
    if (!code) return fail("error", "sem code");
    if (!(sp.get("scope") ?? "").includes("calendar.app.created")) return fail("scope_missing", sp.get("scope"));

    const parsed = await verifyState(sp.get("state") ?? "", env.clientSecret);
    if (!parsed) return fail("state_invalid");

    const admin = adminClient();
    const { data: st } = await admin
      .from("google_oauth_states")
      .update({ used_at: new Date().toISOString() })
      .eq("nonce", parsed.nonce)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("workspace_id, user_id")
      .maybeSingle();
    if (!st) return fail("state_expired_or_used");

    const { data: member } = await admin
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", st.workspace_id)
      .eq("user_id", st.user_id)
      .eq("status", "active")
      .maybeSingle();
    if (member?.role !== "admin") return fail("forbidden");

    const t = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: env.clientId,
        client_secret: env.clientSecret,
        redirect_uri: env.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const tok = (await t.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!tok.access_token || !tok.refresh_token) return fail("token_exchange", `${t.status} ${tok.error ?? ""}`);

    const u = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tok.access_token}` },
    });
    const email = ((await u.json().catch(() => ({}))) as { email?: string }).email ?? null;

    const [{ data: ws }, { data: prev }] = await Promise.all([
      admin.from("workspaces").select("name, timezone").eq("id", st.workspace_id).maybeSingle(),
      admin.from("google_calendar_connections").select("calendar_id, google_email").eq("workspace_id", st.workspace_id).maybeSingle(),
    ]);

    // Reaproveita a agenda anterior se continuar acessível com esta conta; senão cria uma nova.
    let calendarId: string | null = null;
    let calendarName: string | null = null;
    if (prev?.calendar_id && prev.google_email === email) {
      const r = await gcal(tok.access_token, "GET", `/calendars/${encodeURIComponent(prev.calendar_id as string)}`);
      if (r.ok) {
        calendarId = prev.calendar_id as string;
        calendarName = (r.json.summary as string | undefined) ?? null;
      }
    }
    if (!calendarId) {
      calendarName = `4Scale Social · ${ws?.name ?? "Workspace"}`;
      const r = await gcal(tok.access_token, "POST", "/calendars", {
        summary: calendarName,
        description: "Posts agendados e publicados no 4Scale Social. Atualizada automaticamente.",
        timeZone: ws?.timezone ?? "America/Sao_Paulo",
      });
      if (!r.ok || !r.json.id) return fail("calendar_create", r.json.error?.message ?? r.status);
      calendarId = r.json.id;
      // Agenda nova: os eventos antigos ficaram na agenda anterior.
      await admin.from("google_calendar_events").delete().eq("workspace_id", st.workspace_id);
    }

    const now = new Date().toISOString();
    await admin.from("google_calendar_secrets").upsert({
      workspace_id: st.workspace_id,
      refresh_token: tok.refresh_token,
      access_token: tok.access_token,
      access_expires_at: new Date(Date.now() + (tok.expires_in ?? 3600) * 1000).toISOString(),
      updated_at: now,
    });
    const { error: connErr } = await admin.from("google_calendar_connections").upsert({
      workspace_id: st.workspace_id,
      google_email: email,
      calendar_id: calendarId,
      calendar_name: calendarName,
      status: "connected",
      last_error: null,
      connected_by: st.user_id,
      connected_at: now,
    });
    if (connErr) return fail("save", connErr.message);

    try {
      await syncWorkspace(admin, st.workspace_id as string);
    } catch (e) {
      console.warn("[google-callback] primeira sincronização:", (e as Error).message);
    }
    return back("connected");
  } catch (e) {
    return fail("error", e);
  }
});
