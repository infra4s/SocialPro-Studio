// Autenticação das funções chamadas pelo agendador (pg_cron + pg_net):
// header Authorization: Bearer <CRON_SECRET>.
import { env } from "./supabase.ts";

async function digest(v: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
}

export async function cronAuthorized(req: Request): Promise<boolean> {
  const secret = env("CRON_SECRET");
  const m = /^Bearer ([^\s,]+)$/.exec(req.headers.get("Authorization") ?? "");
  if (!m) return false;
  // Comparação em tempo constante sobre os digests (mesmo tamanho).
  const [a, b] = await Promise.all([digest(m[1]!), digest(secret)]);
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i]! ^ b[i]!;
  return r === 0;
}
