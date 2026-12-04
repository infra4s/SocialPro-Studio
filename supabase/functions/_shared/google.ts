// Integração com o Google Agenda — somente servidor (Edge Functions).
// Escopo calendar.app.created: o app cria a própria agenda e só gerencia eventos nela.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { appUrl } from "./tokens.ts";

export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.app.created"];
const CAL = "https://www.googleapis.com/calendar/v3";

export function googleEnv() {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new Error("Google Agenda não configurado: cadastre GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no servidor.");
  }
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
  const redirectUri = Deno.env.get("GOOGLE_REDIRECT_URI") ?? `${supabaseUrl}/functions/v1/google-oauth-callback`;
  return { clientId, clientSecret, redirectUri };
}

export function buildGoogleAuthorizeUrl(env: ReturnType<typeof googleEnv>, state: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: env.clientId,
    redirect_uri: env.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // garante o refresh_token também em reconexões
    include_granted_scopes: "true",
    state,
  }).toString();
  return u.toString();
}

export class GoogleAuthRevoked extends Error {}

// deno-lint-ignore no-explicit-any
type Admin = SupabaseClient<any, any, any>;

/** Token de acesso válido do workspace, renovado pelo refresh_token quando necessário. */
export async function googleAccessToken(admin: Admin, workspaceId: string): Promise<string> {
  const { data: s } = await admin
    .from("google_calendar_secrets")
    .select("refresh_token, access_token, access_expires_at")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!s?.refresh_token) throw new GoogleAuthRevoked("Google Agenda sem autorização. Conecte novamente.");
  if (s.access_token && s.access_expires_at && new Date(s.access_expires_at).getTime() > Date.now() + 60_000) {
    return s.access_token as string;
  }
  const env = googleEnv();
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      grant_type: "refresh_token",
      refresh_token: s.refresh_token as string,
    }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) {
    if (j.error === "invalid_grant") throw new GoogleAuthRevoked("O acesso ao Google foi revogado. Conecte novamente.");
    throw new Error(`Falha ao renovar o acesso ao Google (${j.error ?? r.status}).`);
  }
  await admin
    .from("google_calendar_secrets")
    .update({
      access_token: j.access_token,
      access_expires_at: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId);
  return j.access_token;
}

export async function gcal(token: string, method: string, path: string, body?: unknown) {
  const r = await fetch(`${CAL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, json: j as Record<string, unknown> & { id?: string; error?: { message?: string } } };
}

const TYPE_LABEL: Record<string, string> = { post: "Post", carousel: "Carrossel", reel: "Reels", story: "Story" };
const STATUS: Record<string, [string, string]> = {
  scheduled: ["🗓️", "Agendado"],
  processing: ["⏳", "Publicando"],
  published: ["✅", "Publicado"],
  failed: ["⚠️", "Falhou"],
};
const SYNC_STATUSES = Object.keys(STATUS);
const WINDOW_DAYS = 30;

type PostRow = {
  id: string;
  caption: string | null;
  post_type: string;
  status: string;
  scheduled_at: string | null;
  published_at: string | null;
  timezone: string | null;
  instagram_accounts: { username?: string } | null;
};

function eventFor(p: PostRow) {
  const at = p.published_at ?? p.scheduled_at!;
  const [icon, label] = STATUS[p.status] ?? ["🗓️", p.status];
  const who = p.instagram_accounts?.username ? `@${p.instagram_accounts.username}` : "Sem conta";
  const caption = (p.caption ?? "").trim();
  const start = new Date(at);
  return {
    summary: `${icon} ${who} · ${TYPE_LABEL[p.post_type] ?? p.post_type}`,
    description: [
      caption ? (caption.length > 600 ? `${caption.slice(0, 600)}…` : caption) : "(sem legenda)",
      "",
      `Status: ${label}`,
      `Abrir no 4Scale Social: ${appUrl()}/publicacoes`,
    ].join("\n"),
    start: { dateTime: start.toISOString(), timeZone: p.timezone ?? "America/Sao_Paulo" },
    end: { dateTime: new Date(start.getTime() + 15 * 60_000).toISOString(), timeZone: p.timezone ?? "America/Sao_Paulo" },
    extendedProperties: { private: { socialProPostId: p.id } },
  };
}

async function signature(v: unknown) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(v)));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type SyncResult = { created: number; updated: number; deleted: number; failed: number };

/** Alinha a agenda do Google com os posts do workspace (últimos 30 dias e futuros). */
export async function syncWorkspace(admin: Admin, workspaceId: string): Promise<SyncResult> {
  const res: SyncResult = { created: 0, updated: 0, deleted: 0, failed: 0 };
  const { data: conn } = await admin
    .from("google_calendar_connections")
    .select("calendar_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!conn) return res;

  let token: string;
  try {
    token = await googleAccessToken(admin, workspaceId);
  } catch (e) {
    await admin
      .from("google_calendar_connections")
      .update({ status: "error", last_error: (e as Error).message })
      .eq("workspace_id", workspaceId);
    throw e;
  }
  const cal = `/calendars/${encodeURIComponent(conn.calendar_id as string)}/events`;
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();

  const [{ data: posts, error: postsErr }, { data: maps }] = await Promise.all([
    admin
      .from("posts")
      .select("id, caption, post_type, status, scheduled_at, published_at, timezone, instagram_accounts(username)")
      .eq("workspace_id", workspaceId)
      .in("status", SYNC_STATUSES)
      .or(`scheduled_at.gte.${since},published_at.gte.${since}`),
    admin.from("google_calendar_events").select("post_id, event_id, signature").eq("workspace_id", workspaceId),
  ]);
  if (postsErr) throw new Error("Não foi possível ler os posts.");

  const desired = new Map<string, PostRow>();
  for (const p of (posts ?? []) as unknown as PostRow[]) if (p.published_at ?? p.scheduled_at) desired.set(p.id, p);
  const mapped = new Map((maps ?? []).map((m) => [m.post_id as string, m]));

  for (const [id, p] of desired) {
    const body = eventFor(p);
    const sig = await signature(body);
    const m = mapped.get(id);
    if (m && m.signature === sig) continue;
    let eventId = m?.event_id as string | undefined;
    let r = eventId ? await gcal(token, "PUT", `${cal}/${encodeURIComponent(eventId)}`, body) : null;
    if (!r || r.status === 404 || r.status === 410) {
      r = await gcal(token, "POST", cal, body);
      eventId = r.json.id;
      if (r.ok) res.created++;
    } else if (r.ok) res.updated++;
    if (!r.ok || !eventId) {
      res.failed++;
      console.warn(`[google-sync] ${workspaceId}/${id}: ${r.json.error?.message ?? r.status}`);
      continue;
    }
    await admin
      .from("google_calendar_events")
      .upsert({ workspace_id: workspaceId, post_id: id, event_id: eventId, signature: sig, updated_at: new Date().toISOString() });
  }

  // Eventos cujo post saiu da agenda (excluído, voltou a rascunho). Posts antigos fora da janela ficam como estão.
  const stale = [...mapped.keys()].filter((id) => !desired.has(id));
  if (stale.length) {
    const { data: still } = await admin.from("posts").select("id, status").in("id", stale);
    const keep = new Set((still ?? []).filter((p) => SYNC_STATUSES.includes(p.status as string)).map((p) => p.id as string));
    for (const id of stale) {
      if (keep.has(id)) continue;
      const r = await gcal(token, "DELETE", `${cal}/${encodeURIComponent(mapped.get(id)!.event_id as string)}`);
      if (!r.ok && r.status !== 404 && r.status !== 410) {
        res.failed++;
        continue;
      }
      await admin.from("google_calendar_events").delete().eq("workspace_id", workspaceId).eq("post_id", id);
      res.deleted++;
    }
  }

  await admin
    .from("google_calendar_connections")
    .update({
      status: "connected",
      last_error: res.failed ? `${res.failed} evento(s) não sincronizado(s) na última execução.` : null,
      last_sync_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId);
  return res;
}
