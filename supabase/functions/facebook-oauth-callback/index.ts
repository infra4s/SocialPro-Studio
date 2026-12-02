// facebook-oauth-callback: retorno do Login do Facebook (Instagram API com Login do Facebook).
// Valida o state, troca o code por token de longa duração, lista as Páginas do usuário com a
// conta profissional do Instagram vinculada e deixa as contas PENDENTES até a escolha
// (meta-pending-list / meta-confirm-connect). Cada falha volta para APP_URL/contas?meta=<código>.
import { adminClient } from "../_shared/supabase.ts";
import { appUrl } from "../_shared/tokens.ts";
import { fbEnv, GRAPH, igErrorCode, PENDING_TTL_MS, verifyState } from "../_shared/meta.ts";

type Page = {
  id: string;
  name?: string;
  instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
};

Deno.serve(async (req) => {
  const origin = appUrl();
  const back = (q: string) =>
    new Response(null, { status: 302, headers: { Location: new URL(`/contas?${q}`, origin).toString() } });
  const fail = (code: string, detail?: unknown) => {
    console.error(`[fb-callback] ${code}`, detail ?? "");
    return back(`meta=${code}`);
  };

  try {
    let env: ReturnType<typeof fbEnv>;
    try {
      env = fbEnv();
    } catch {
      return back("meta=not_configured");
    }

    const sp = new URL(req.url).searchParams;
    const fbErr = igErrorCode(sp);
    if (fbErr) return fail(fbErr === "cancelled" ? "fb_cancelled" : "fb_error", sp.get("error_description"));
    const code = sp.get("code");
    if (!code) return fail("fb_error", "sem code");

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

    // Troca do code por token de usuário (curto) e depois por token longo (~60 dias).
    const ex = new URL(`${GRAPH}/oauth/access_token`);
    ex.searchParams.set("client_id", env.appId);
    ex.searchParams.set("client_secret", env.appSecret);
    ex.searchParams.set("redirect_uri", env.redirectUri);
    ex.searchParams.set("code", code);
    const t = await fetch(ex);
    const short = (await t.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
    if (!short.access_token) return fail("fb_token_exchange", `${t.status} ${short.error?.message ?? ""}`);

    const lx = new URL(`${GRAPH}/oauth/access_token`);
    lx.searchParams.set("grant_type", "fb_exchange_token");
    lx.searchParams.set("client_id", env.appId);
    lx.searchParams.set("client_secret", env.appSecret);
    lx.searchParams.set("fb_exchange_token", short.access_token);
    const l = await fetch(lx);
    const long = (await l.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    const userToken = long.access_token ?? short.access_token;
    const tokenExpiresAt = long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null;

    // Permissões efetivamente concedidas.
    const pr = await fetch(`${GRAPH}/me/permissions?access_token=${encodeURIComponent(userToken)}`);
    const pj = (await pr.json().catch(() => ({}))) as { data?: Array<{ permission: string; status: string }> };
    const permissions = (pj.data ?? []).filter((p) => p.status === "granted").map((p) => p.permission);

    // Páginas do usuário (pages_show_list) e a conta do Instagram ligada a cada uma
    // (pages_read_engagement + instagram_basic).
    const pages: Page[] = [];
    let next: string | null =
      `${GRAPH}/me/accounts?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}&limit=100&access_token=${encodeURIComponent(userToken)}`;
    for (let i = 0; next && i < 10; i++) {
      const r = await fetch(next);
      const j = (await r.json().catch(() => ({}))) as {
        data?: Page[];
        paging?: { next?: string };
        error?: { message?: string };
      };
      if (!r.ok) return fail("fb_pages", j.error?.message ?? r.status);
      pages.push(...(j.data ?? []));
      next = j.paging?.next ?? null;
    }

    // Páginas do portfólio empresarial (acesso só pela empresa) não aparecem em me/accounts.
    // As Páginas escolhidas na janela de autorização vêm em granular_scopes do token.
    const known = new Set(pages.map((p) => p.id));
    const dbg = await fetch(
      `${GRAPH}/debug_token?input_token=${encodeURIComponent(userToken)}&access_token=${encodeURIComponent(`${env.appId}|${env.appSecret}`)}`,
    );
    const dj = (await dbg.json().catch(() => ({}))) as {
      data?: { granular_scopes?: Array<{ scope: string; target_ids?: string[] }> };
    };
    const grantedPageIds = new Set<string>();
    for (const g of dj.data?.granular_scopes ?? []) {
      if (g.scope === "pages_show_list" || g.scope === "pages_read_engagement") {
        for (const id of g.target_ids ?? []) if (!known.has(id)) grantedPageIds.add(id);
      }
    }
    for (const id of [...grantedPageIds].slice(0, 100)) {
      const r = await fetch(
        `${GRAPH}/${id}?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(userToken)}`,
      );
      const p = (await r.json().catch(() => ({}))) as Page & { error?: { message?: string } };
      if (r.ok && p.id) pages.push(p);
      else console.warn(`[fb-callback] página ${id}:`, p.error?.message ?? r.status);
    }

    const accounts: Array<{
      instagram_user_id: string;
      username: string;
      name: string | null;
      profile_picture: string | null;
      facebook_page_id: string | null;
      facebook_page_name: string | null;
    }> = pages
      .filter((p) => p.instagram_business_account?.id && p.instagram_business_account.username)
      .map((p) => ({
        instagram_user_id: String(p.instagram_business_account!.id),
        username: p.instagram_business_account!.username!,
        name: p.instagram_business_account!.name ?? null,
        profile_picture: p.instagram_business_account!.profile_picture_url ?? null,
        facebook_page_id: p.id,
        facebook_page_name: p.name ?? null,
      }));
    // Contas do Instagram concedidas diretamente (sem Página na lista): lê cada uma pelo ID.
    const igIds = new Set<string>();
    for (const g of dj.data?.granular_scopes ?? []) {
      if (g.scope === "instagram_basic") for (const id of g.target_ids ?? []) igIds.add(id);
    }
    for (const id of [...igIds].slice(0, 100)) {
      if (accounts.some((a) => a.instagram_user_id === id)) continue;
      const r = await fetch(
        `${GRAPH}/${id}?fields=id,username,name,profile_picture_url&access_token=${encodeURIComponent(userToken)}`,
      );
      const ig = (await r.json().catch(() => ({}))) as {
        id?: string;
        username?: string;
        name?: string;
        profile_picture_url?: string;
        error?: { message?: string };
      };
      if (!r.ok || !ig.id || !ig.username) {
        console.warn(`[fb-callback] instagram ${id}:`, ig.error?.message ?? r.status);
        continue;
      }
      accounts.push({
        instagram_user_id: String(ig.id),
        username: ig.username,
        name: ig.name ?? null,
        profile_picture: ig.profile_picture_url ?? null,
        facebook_page_id: null,
        facebook_page_name: null,
      });
    }

    if (!accounts.length) {
      return fail(
        "no_accounts",
        `${pages.length} página(s) sem Instagram profissional; granular=${JSON.stringify(dj.data?.granular_scopes ?? [])}`,
      );
    }

    const { error } = await admin.from("meta_pending_connections").insert({
      nonce: parsed.nonce,
      workspace_id: st.workspace_id,
      client_id: st.client_id,
      user_id: st.user_id,
      user_token: userToken,
      token_expires_at: tokenExpiresAt,
      permissions,
      auth_provider: "facebook",
      accounts,
      expires_at: new Date(Date.now() + PENDING_TTL_MS).toISOString(),
    });
    if (error) return fail("save", error.message);
    return back(`meta=select&n=${encodeURIComponent(parsed.nonce)}`);
  } catch (e) {
    return fail("error", (e as Error).message);
  }
});
