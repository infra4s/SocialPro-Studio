// Clientes Supabase para as Edge Functions.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new HttpError(500, `Variável de ambiente ausente: ${name}`);
  return v;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Cliente com SUPABASE_SERVICE_ROLE_KEY: ignora RLS. Use somente após validar permissões. */
export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), noSession);
}

function bearer(req: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "");
  return m ? m[1]!.trim() : null;
}

/**
 * Exige um usuário autenticado (JWT de sessão do Supabase Auth).
 * Retorna um cliente "como o usuário" (RLS aplicada) e o cliente admin.
 */
export async function requireUser(req: Request) {
  const token = bearer(req);
  if (!token) throw new HttpError(401, "Sessão expirada. Entre novamente.");
  const admin = adminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Sessão expirada. Entre novamente.");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  const supabase = createClient(env("SUPABASE_URL"), anonKey, {
    ...noSession,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  return { userId: data.user.id, supabase, admin };
}
