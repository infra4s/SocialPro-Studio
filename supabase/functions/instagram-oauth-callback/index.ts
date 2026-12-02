// instagram-oauth-callback: retorno do Instagram Login (META_REDIRECT_URI aponta para cá).
// Valida o state (assinatura, expiração, uso único), recupera do banco quem iniciou a transação,
// troca o code por token de longa duração e deixa a conta PENDENTE até a confirmação
// (meta-confirm-connect). Cada falha volta para APP_URL/contas?meta=<código>.
import { adminClient } from "../_shared/supabase.ts";
import { appUrl } from "../_shared/tokens.ts";
import { IG_GRAPH, igEnv, igErrorCode, PENDING_TTL_MS, verifyState } from "../_shared/meta.ts";

Deno.serve(async (req) => {
  const origin = appUrl();
  const back = (q: string) =>
    new Response(null, { status: 302, headers: { Location: new URL(`/contas?${q}`, origin).toString() } });
  const fail = (code: string, detail?: unknown) => {
    console.error(`[meta-callback] ${code}`, detail ?? "");
    return back(`meta=${code}`);
  };

  try {
    let env: ReturnType<typeof igEnv>;
    try {
      env = igEnv();
    } catch {
      return back("meta=not_configured");
    }

    const sp = new URL(req.url).searchParams;
    const igErr = igErrorCode(sp);
    if (igErr) return fail(igErr, sp.get("error_description"));
    const code = sp.get("code");
    if (!code) return fail("ig_error", "sem code");

    const parsed = await verifyState(sp.get("state") ?? "", env.appSecret);
    if (!parsed) return fail("state_invalid");

    const admin = adminClient();
    const { data: st } = await admin
      .from("meta_oauth_states")
      .update({ used_at: new Date().toISOString() })
      .eq("nonce", parsed.nonce)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("workspace_id, client_id, user_id")
      .maybeSingle();
    if (!st) return fail("state_expired_or_used");

    const [{ data: member }, { data: client }] = await Promise.all([
      admin
        .from("workspace_members")
        .select("role")
        .eq("workspace_id", st.workspace_id)
        .eq("user_id", st.user_id)
        .eq("status", "active")
        .maybeSingle(),
      admin.from("clients").select("id").eq("id", st.client_id).eq("workspace_id", st.workspace_id).maybeSingle(),
    ]);
    if (!member || member.role === "viewer" || !client) return fail("forbidden");

    // Troca do code por token curto. A Meta pode anexar "#_" ao code.
    const form = new URLSearchParams({
      client_id: env.appId,
      client_secret: env.appSecret,
      grant_type: "authorization_code",
      redirect_uri: env.redirectUri,
      code: code.replace(/#_$/, ""),
    });
    const t = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form });
    const shortJson = (await t.json().catch(() => ({}))) as {
      access_token?: string;
      permissions?: string[] | string;
      data?: Array<{ access_token?: string; permissions?: string }>;
      error_message?: string;
    };
    const shortToken = shortJson.access_token ?? shortJson.data?.[0]?.access_token;
    if (!shortToken) return fail("token_exchange", `${t.status} ${shortJson.error_message ?? ""}`);
    const rawPerms = shortJson.permissions ?? shortJson.data?.[0]?.permissions ?? [];
    const permissions = Array.isArray(rawPerms) ? rawPerms : String(rawPerms).split(",").filter(Boolean);

    // Token de longa duração (60 dias).
    const l = await fetch(
      `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${env.appSecret}&access_token=${shortToken}`,
    );
    const long = (await l.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    const userToken = long.access_token ?? shortToken;
    const tokenExpiresAt = long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null;

    // Identidade da conta autorizada: sempre vinda da API.
    const me = await fetch(
      `${IG_GRAPH}/me?fields=user_id,username,name,profile_picture_url,account_type&access_token=${userToken}`,
    );
    const prof = (await me.json().catch(() => ({}))) as {
      user_id?: string;
      id?: string;
      username?: string;
      name?: string;
      profile_picture_url?: string;
    };
    const igId = prof.user_id ?? prof.id;
    if (!igId || !prof.username) return fail("profile", me.status);

    const { error } = await admin.from("meta_pending_connections").insert({
      nonce: parsed.nonce,
      workspace_id: st.workspace_id,
      client_id: st.client_id,
      user_id: st.user_id,
      user_token: userToken,
      token_expires_at: tokenExpiresAt,
      permissions,
      auth_provider: "instagram",
      accounts: [
        {
          instagram_user_id: String(igId),
          username: prof.username,
          name: prof.name ?? null,
          profile_picture: prof.profile_picture_url ?? null,
          facebook_page_id: null,
          facebook_page_name: null,
        },
      ],
      expires_at: new Date(Date.now() + PENDING_TTL_MS).toISOString(),
    });
    if (error) return fail("save", error.message);
    // O frontend grava o nonce em cookie ao receber ?meta=select&n=... (retomada após login).
    return back(`meta=select&n=${encodeURIComponent(parsed.nonce)}`);
  } catch (e) {
    return fail("error", (e as Error).message);
  }
});
