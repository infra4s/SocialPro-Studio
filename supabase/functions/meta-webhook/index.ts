// meta-webhook: URLs de webhook da Meta, uma por produto.
//   /functions/v1/meta-webhook/instagram | /facebook | /messenger
// GET  → verificação da Meta (hub.challenge), com o token META_WEBHOOK_VERIFY_TOKEN.
// POST → evento assinado (X-Hub-Signature-256). Por enquanto só valida e registra no log.

const SOURCES = ["instagram", "facebook", "messenger"] as const;
type Source = (typeof SOURCES)[number];

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

function sourceOf(url: URL): Source | null {
  const last = url.pathname.replace(/\/+$/, "").split("/").pop() ?? "";
  return (SOURCES as readonly string[]).includes(last) ? (last as Source) : null;
}

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparação em tempo constante. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Instagram Login assina com o segredo do app do Instagram; Facebook e Messenger, com o do app da Meta. */
async function validSignature(source: Source, header: string | null, payload: string): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const received = header.slice(7).toLowerCase();
  const secrets = (
    source === "instagram"
      ? [Deno.env.get("INSTAGRAM_APP_SECRET"), Deno.env.get("META_APP_SECRET")]
      : [Deno.env.get("META_APP_SECRET")]
  ).filter((s): s is string => !!s);
  for (const s of secrets) if (safeEqual(await hmacHex(s, payload), received)) return true;
  return false;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const source = sourceOf(url);
  if (!source) return text("Not found", 404);

  if (req.method === "GET") {
    const expected = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN");
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token") ?? "";
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    if (expected && mode === "subscribe" && safeEqual(token, expected)) return text(challenge);
    return text("Forbidden", 403);
  }

  if (req.method === "POST") {
    const payload = await req.text();
    if (!(await validSignature(source, req.headers.get("x-hub-signature-256"), payload))) {
      console.warn(`[meta-webhook:${source}] assinatura inválida`);
      return text("Invalid signature", 401);
    }
    try {
      const body = JSON.parse(payload) as { object?: string; entry?: { id?: string; changes?: { field?: string }[]; messaging?: unknown[] }[] };
      const fields = (body.entry ?? []).flatMap((e) => [
        ...(e.changes ?? []).map((c) => c.field ?? "?"),
        ...(e.messaging?.length ? ["messaging"] : []),
      ]);
      console.log(`[meta-webhook:${source}] object=${body.object} entries=${body.entry?.length ?? 0} fields=${fields.join(",")}`);
    } catch {
      console.warn(`[meta-webhook:${source}] corpo não é JSON`);
    }
    // A Meta espera 200 rapidamente; sem isso, reenvia e pode desativar a assinatura.
    return text("EVENT_RECEIVED");
  }

  return text("Method not allowed", 405);
});
