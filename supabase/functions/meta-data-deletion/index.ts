// meta-data-deletion: "URL de solicitação de exclusão de dados" do Login do Instagram (e, opcionalmente, do Facebook).
//
// POST (chamado pela Meta, form-urlencoded com signed_request):
//   apaga o token, remove os dados de perfil vindos da Meta e responde
//   { "url": "<onde acompanhar>", "confirmation_code": "<código>" }, como a Meta exige.
// GET ?code=<código> (aberto pelo usuário): mostra o status da solicitação.
//
// Público: verify_jwt = false. A autenticidade do POST vem da assinatura HMAC com a chave secreta do app.
import { createClient } from "npm:@supabase/supabase-js@2";
import { newConfirmationCode, parseSignedRequest, readSignedRequest } from "../_shared/signed-request.ts";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
// O Supabase entrega HTML como texto puro nos domínios *.supabase.co, por isso a página de status é texto.
const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function statusUrl(code: string) {
  const base = Deno.env.get("SUPABASE_URL")!.replace(/\/$/, "");
  return `${base}/functions/v1/meta-data-deletion?code=${encodeURIComponent(code)}`;
}

async function showStatus(code: string) {
  if (!/^[A-Z0-9]{6,32}$/.test(code)) return text("Código inválido / Invalid code.", 400);
  const { data } = await admin()
    .from("meta_data_deletion_requests")
    .select("status, created_at, completed_at")
    .eq("confirmation_code", code)
    .maybeSingle();
  if (!data) return text("Solicitação não encontrada / Request not found.", 404);
  const done = data.status === "completed";
  return text(
    [
      "4Scale Social — Exclusão de dados / Data deletion",
      "",
      `Código / Code: ${code}`,
      `Recebida em / Received: ${data.created_at}`,
      done
        ? `Status: concluída em ${data.completed_at} / completed`
        : "Status: em andamento / in progress",
      "",
      "Removemos os tokens de acesso e os dados de perfil recebidos da Meta para esta conta.",
      "We removed the access tokens and the profile data received from Meta for this account.",
      "",
      "Dúvidas / Questions: https://socialpro.4scale.com.br/exclusao-de-dados",
    ].join("\n"),
  );
}

Deno.serve(async (req) => {
  if (req.method === "GET") return showStatus(new URL(req.url).searchParams.get("code") ?? "");
  if (req.method !== "POST") return text("Method not allowed", 405);

  const signed = await readSignedRequest(req);
  if (!signed) return json({ error: "Missing signed_request" }, 400);

  const payload = await parseSignedRequest(signed, [
    Deno.env.get("INSTAGRAM_APP_SECRET"),
    Deno.env.get("META_APP_SECRET"),
  ]);
  if (!payload) {
    console.warn("[meta-data-deletion] assinatura inválida");
    return json({ error: "Invalid signed_request" }, 400);
  }

  const userId = payload.user_id != null ? String(payload.user_id) : "";
  const db = admin();
  const code = newConfirmationCode();

  const { error: insErr } = await db
    .from("meta_data_deletion_requests")
    .insert({ confirmation_code: code, status: "pending" });
  if (insErr) {
    console.error("[meta-data-deletion] erro ao registrar", insErr.message);
    return json({ error: "Temporary error" }, 500); // a Meta tenta de novo
  }

  let affected = 0;
  if (userId) {
    const { data: accounts } = await db.from("instagram_accounts").select("id").eq("instagram_user_id", userId);
    const ids = (accounts ?? []).map((a: { id: string }) => a.id);
    affected = ids.length;
    if (ids.length) {
      await db.from("instagram_account_secrets").delete().in("account_id", ids);
      // Histórico de seguidores e métricas também vieram da Meta.
      await db.from("instagram_followers_daily").delete().in("account_id", ids);
      // As publicações da agência continuam no sistema, mas os dados de perfil vindos da Meta saem.
      await db
        .from("instagram_accounts")
        .update({
          connection_status: "disconnected",
          instagram_user_id: null,
          username: "conta removida",
          name: null,
          profile_picture: null,
          facebook_page_id: null,
          facebook_page_name: null,
          followers_count: null,
          media_count: null,
          insights: null,
          insights_updated_at: null,
        })
        .in("id", ids);
    }
    await db.from("meta_pending_connections").delete().contains("accounts", [{ instagram_user_id: userId }]);
  }

  await db
    .from("meta_data_deletion_requests")
    .update({ status: "completed", accounts_affected: affected, completed_at: new Date().toISOString() })
    .eq("confirmation_code", code);

  console.log(`[meta-data-deletion] code=${code} contas=${affected}`);
  return json({ url: statusUrl(code), confirmation_code: code });
});
