// meta-deauthorize: "URL de callback de desautorização" do Login do Instagram (e, opcionalmente, do Facebook).
// A Meta chama este endereço (POST, form-urlencoded, campo signed_request) quando o usuário remove o app
// nas configurações do Instagram/Facebook. Apagamos o token e marcamos a conta como desconectada.
// Público: verify_jwt = false. A autenticidade vem da assinatura HMAC com a chave secreta do app.
import { createClient } from "npm:@supabase/supabase-js@2";
import { parseSignedRequest, readSignedRequest } from "../_shared/signed-request.ts";

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return text("Method not allowed", 405);

  const signed = await readSignedRequest(req);
  if (!signed) return text("Missing signed_request", 400);

  const payload = await parseSignedRequest(signed, [
    Deno.env.get("INSTAGRAM_APP_SECRET"),
    Deno.env.get("META_APP_SECRET"),
  ]);
  if (!payload) {
    console.warn("[meta-deauthorize] assinatura inválida");
    return text("Invalid signed_request", 400);
  }

  const userId = payload.user_id != null ? String(payload.user_id) : "";
  if (!userId) return text("ok");

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: accounts, error } = await admin
    .from("instagram_accounts")
    .select("id")
    .eq("instagram_user_id", userId);
  if (error) {
    console.error("[meta-deauthorize] erro ao buscar contas", error.message);
    return text("Temporary error", 500); // a Meta tenta de novo
  }

  const ids = (accounts ?? []).map((a: { id: string }) => a.id);
  if (ids.length) {
    await admin.from("instagram_account_secrets").delete().in("account_id", ids);
    await admin.from("instagram_accounts").update({ connection_status: "disconnected" }).in("id", ids);
  }
  // Autorizações ainda não confirmadas na tela "Escolha as contas" também guardam token.
  await admin.from("meta_pending_connections").delete().contains("accounts", [{ instagram_user_id: userId }]);

  // Se nada casou, registramos o ID recebido para conferir qual identificador a Meta envia.
  console.log(`[meta-deauthorize] user_id=${userId} contas_desconectadas=${ids.length}`);
  return text("ok");
});
