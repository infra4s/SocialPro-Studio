// Integração oficial Meta/Instagram — somente servidor (Edge Functions).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const GRAPH = "https://graph.facebook.com/v21.0";
export const IG_GRAPH = "https://graph.instagram.com/v21.0";
export const IG_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_insights",
];
export const graphBase = (p: string | null | undefined) => (p === "instagram" ? IG_GRAPH : GRAPH);

export const STATE_TTL_MS = 10 * 60_000;
export const PENDING_TTL_MS = 30 * 60_000;

export function igEnv() {
  const appId = Deno.env.get("INSTAGRAM_APP_ID");
  const appSecret = Deno.env.get("INSTAGRAM_APP_SECRET");
  const redirectUri = Deno.env.get("META_REDIRECT_URI");
  if (!appId || !appSecret || !redirectUri) {
    throw new Error(
      "Login do Instagram não configurado: cadastre INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET e META_REDIRECT_URI.",
    );
  }
  return { appId, appSecret, redirectUri };
}

/** Credenciais do app da Meta para contas conectadas pelo Login do Facebook. */
export function metaEnv() {
  const appId = Deno.env.get("META_APP_ID");
  const appSecret = Deno.env.get("META_APP_SECRET");
  if (!appId || !appSecret) throw new Error("META_APP_ID/META_APP_SECRET não configurados.");
  return { appId, appSecret };
}

// Instagram API com Login do Facebook: a conta do Instagram é gerenciada por uma Página.
export const FB_SCOPES = [
  "public_profile",
  "pages_show_list",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_content_publish",
];

export function fbEnv() {
  let base: ReturnType<typeof metaEnv>;
  try {
    base = metaEnv();
  } catch {
    throw new Error("Login do Facebook não configurado: cadastre META_APP_ID e META_APP_SECRET.");
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const redirectUri =
    Deno.env.get("META_FB_REDIRECT_URI") ?? `${supabaseUrl.replace(/\/$/, "")}/functions/v1/facebook-oauth-callback`;
  // Login do Facebook para Empresas usa uma configuração (config_id) no lugar de scope.
  const configId = Deno.env.get("META_LOGIN_CONFIG_ID") || null;
  return { ...base, redirectUri, configId };
}

/** URL oficial do diálogo de Login do Facebook. */
export function buildFbAuthorizeUrl(env: ReturnType<typeof fbEnv>, state: string) {
  const url = new URL("https://www.facebook.com/v21.0/dialog/oauth");
  url.searchParams.set("client_id", env.appId);
  url.searchParams.set("redirect_uri", env.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  if (env.configId) url.searchParams.set("config_id", env.configId);
  else url.searchParams.set("scope", FB_SCOPES.join(","));
  url.searchParams.set("auth_type", "rerequest");
  return url.toString();
}

/** URL oficial de autorização do Instagram Login. force_reauth impede uso silencioso da sessão do navegador. */
export function buildIgAuthorizeUrl(appId: string, redirectUri: string, state: string) {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", IG_SCOPES.join(","));
  url.searchParams.set("state", state);
  url.searchParams.set("force_reauth", "true");
  return url.toString();
}

// ---------- state assinado (HMAC-SHA256, base64url) ----------
const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): string {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  return new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)));
}

async function hmac(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body))));
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function signState(nonce: string, secret: string, now = Date.now()) {
  const body = b64url(enc.encode(JSON.stringify({ n: nonce, e: now + STATE_TTL_MS })));
  return `${body}.${await hmac(secret, body)}`;
}

export async function verifyState(state: string, secret: string, now = Date.now()): Promise<{ nonce: string } | null> {
  const [body, sig, extra] = state.split(".");
  if (!body || !sig || extra !== undefined) return null;
  if (!safeEqual(sig, await hmac(secret, body))) return null;
  try {
    const data = JSON.parse(fromB64url(body)) as { n?: unknown; e?: unknown };
    if (typeof data.n !== "string" || typeof data.e !== "number" || now > data.e) return null;
    return { nonce: data.n };
  } catch {
    return null;
  }
}

export function newNonce() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return b64url(b);
}

/** Traduz o retorno de erro do Instagram (antes da troca do code). */
export function igErrorCode(sp: URLSearchParams): string | null {
  const err = sp.get("error");
  if (!err) return null;
  const reason = sp.get("error_reason") ?? "";
  if (err === "access_denied" || reason === "user_denied") return "cancelled";
  return "ig_error";
}

// ---------- publicação ----------
async function graphPost(base: string, path: string, params: Record<string, string>) {
  const res = await fetch(`${base}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const json = (await res.json()) as { id?: string; post_id?: string; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message ?? "Erro na API da Meta.");
  return json;
}

// Todo container (foto ou vídeo) precisa estar FINISHED antes do media_publish;
// sem isso a Meta responde "Media ID is not available".
async function waitContainer(base: string, id: string, token: string) {
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`${base}/${id}?fields=status_code&access_token=${token}`);
    const j = (await r.json()) as { status_code?: string };
    if (j.status_code === "FINISHED") return;
    if (j.status_code === "ERROR" || j.status_code === "EXPIRED") throw new Error("A Meta não conseguiu processar a mídia.");
    await new Promise((res) => setTimeout(res, 3000));
  }
  throw new Error("Tempo esgotado aguardando o processamento da mídia pela Meta.");
}

/** Marca como "processing" somente se ainda estiver agendada (evita publicação duplicada). */
export async function claimPost(admin: SupabaseClient, postId: string) {
  const { data } = await admin
    .from("posts")
    .update({ status: "processing" })
    .eq("id", postId)
    .eq("status", "scheduled")
    .select("id");
  return !!data?.length;
}

/** Publica uma publicação (já em "processing") e grava published ou failed + mensagem. */
export async function publishPost(admin: SupabaseClient, postId: string) {
  const fail = async (message: string) => {
    await admin.from("posts").update({ status: "failed", error_message: message }).eq("id", postId);
    return { id: postId, status: "failed" as const, message };
  };

  const { data: post } = await admin
    .from("posts")
    .select("id, workspace_id, caption, hashtags, post_type, instagram_account_id, location_id")
    .eq("id", postId)
    .maybeSingle();
  if (!post) return fail("Publicação não encontrada.");
  if (!post.instagram_account_id) return fail("Publicação sem conta do Instagram vinculada.");

  const { data: account } = await admin
    .from("instagram_accounts")
    .select("workspace_id, instagram_user_id, connection_status, auth_provider")
    .eq("id", post.instagram_account_id)
    .maybeSingle();
  if (!account || account.workspace_id !== post.workspace_id) {
    return fail("A conta do Instagram não pertence à organização desta publicação.");
  }
  const { data: secret } = await admin
    .from("instagram_account_secrets")
    .select("access_token")
    .eq("account_id", post.instagram_account_id)
    .maybeSingle();
  if (!account.instagram_user_id || account.connection_status !== "connected" || !secret?.access_token) {
    return fail("Conta do Instagram não conectada à Meta. Conecte a conta em Contas.");
  }

  const { data: media } = await admin
    .from("post_media")
    .select("media_url, media_type, position")
    .eq("post_id", postId)
    .order("position");
  if (!media?.length) return fail("Publicação sem mídia.");

  try {
    // A Meta baixa a mídia por URL pública: usamos URLs assinadas temporárias.
    const signed = await Promise.all(
      media.map(async (m: { media_url: string; media_type: string }) => {
        const { data } = await admin.storage.from("media").createSignedUrl(m.media_url, 60 * 60);
        if (!data?.signedUrl) throw new Error("Não foi possível gerar a URL da mídia.");
        return { url: data.signedUrl, video: m.media_type.startsWith("video") };
      }),
    );

    const ig = account.instagram_user_id as string;
    const base = graphBase(account.auth_provider);
    const token = secret.access_token as string;
    const caption = [post.caption, post.hashtags].filter(Boolean).join("\n\n");
    const loc: Record<string, string> =
      post.location_id && post.post_type !== "story" ? { location_id: post.location_id } : {};
    const create = async (p: Record<string, string>, video: boolean) => {
      const { id } = await graphPost(base, `${ig}/media`, { ...p, access_token: token });
      if (!id) throw new Error("Falha ao criar o container de mídia.");
      await waitContainer(base, id, token);
      return id;
    };

    let containerId: string;
    if (post.post_type === "carousel") {
      const children: string[] = [];
      for (const s of signed.slice(0, 10)) {
        children.push(
          await create(
            s.video
              ? { media_type: "VIDEO", video_url: s.url, is_carousel_item: "true" }
              : { image_url: s.url, is_carousel_item: "true" },
            s.video,
          ),
        );
      }
      containerId = await create({ media_type: "CAROUSEL", children: children.join(","), caption, ...loc }, false);
    } else {
      const f = signed[0];
      if (!f) throw new Error("Publicação sem mídia.");
      const params: Record<string, string> =
        post.post_type === "story"
          ? f.video
            ? { media_type: "STORIES", video_url: f.url }
            : { media_type: "STORIES", image_url: f.url }
          : f.video
            ? { media_type: "REELS", video_url: f.url, caption, ...loc }
            : { image_url: f.url, caption, ...loc };
      containerId = await create(params, f.video);
    }

    // Mesmo com o container FINISHED, a Meta às vezes ainda não liberou a mídia: tenta de novo.
    let published: { id?: string } = {};
    for (let attempt = 1; ; attempt++) {
      try {
        published = await graphPost(base, `${ig}/media_publish`, { creation_id: containerId, access_token: token });
        break;
      } catch (e) {
        if (attempt >= 5 || !/Media ID is not available/i.test((e as Error).message)) throw e;
        await new Promise((res) => setTimeout(res, 3000 * attempt));
      }
    }
    if (!published.id) throw new Error("Falha ao publicar no Instagram.");

    await admin
      .from("posts")
      .update({
        status: "published",
        published_at: new Date().toISOString(),
        instagram_media_id: published.id,
        error_message: null,
      })
      .eq("id", postId);
    return { id: postId, status: "published" as const };
  } catch (e) {
    return fail((e as Error).message);
  }
}
