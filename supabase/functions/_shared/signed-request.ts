// Validação do signed_request que a Meta envia nos callbacks de desautorização e exclusão de dados.
// Formato: <assinatura base64url>.<payload base64url>, assinatura = HMAC-SHA256(payload, chave secreta do app).
// Sem dependências do Deno: roda também no Node (usado nos testes).

export type SignedRequestPayload = {
  algorithm?: string;
  user_id?: string | number;
  issued_at?: number;
  [k: string]: unknown;
};

const enc = new TextEncoder();

function b64urlToBytes(s: string): Uint8Array {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}

function bytesToB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i]! ^ b[i]!;
  return r === 0;
}

async function hmacSha256(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/**
 * Valida o signed_request com qualquer uma das chaves secretas informadas
 * (app do Instagram e, opcionalmente, app do Facebook). Retorna o payload ou null.
 */
export async function parseSignedRequest(
  signedRequest: string,
  secrets: Array<string | undefined | null>,
): Promise<SignedRequestPayload | null> {
  const parts = signedRequest.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [sigB64, payloadB64] = parts as [string, string];

  let sig: Uint8Array;
  let payload: SignedRequestPayload;
  try {
    sig = b64urlToBytes(sigB64);
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(payloadB64)));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  if (String(payload.algorithm ?? "").toUpperCase() !== "HMAC-SHA256") return null;

  for (const secret of secrets) {
    if (!secret) continue;
    if (safeEqual(sig, await hmacSha256(secret, payloadB64))) return payload;
  }
  return null;
}

/** Gera um signed_request válido (usado só nos testes). */
export async function buildSignedRequest(payload: SignedRequestPayload, secret: string): Promise<string> {
  const payloadB64 = bytesToB64url(enc.encode(JSON.stringify(payload)));
  return `${bytesToB64url(await hmacSha256(secret, payloadB64))}.${payloadB64}`;
}

/** Lê o campo signed_request do corpo (form-urlencoded, como a Meta envia, ou JSON). */
export async function readSignedRequest(req: Request): Promise<string | null> {
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body = (await req.json()) as { signed_request?: unknown };
      return typeof body.signed_request === "string" ? body.signed_request : null;
    }
    const form = await req.formData();
    const v = form.get("signed_request");
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

/** Código de confirmação aleatório e legível (sem caracteres ambíguos). */
export function newConfirmationCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
