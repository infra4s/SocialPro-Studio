// meta-delete-account: exclui a conexão de uma conta e revoga o acesso guardado na plataforma.
// A Meta não oferece revogação por API para o Login do Instagram, e no Login do Facebook a revogação
// derrubaria todas as Páginas do usuário; por isso o token é apagado aqui e o dono remove o app na Meta.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = z.object({ accountId: z.string().uuid() }).parse(await readBody(req));

  const { data: acc } = await supabase
    .from("instagram_accounts")
    .select("id, workspace_id")
    .eq("id", data.accountId)
    .maybeSingle();
  if (!acc) throw new Error("Conta não encontrada.");
  const { data: member } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", acc.workspace_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (member?.role !== "admin" && member?.role !== "editor") {
    throw new Error("Apenas administradores e gestores podem excluir contas.");
  }

  // Agendamentos desta conta voltam a rascunho: sem conta, não poderiam ser publicados.
  const { data: unscheduled, error: postsError } = await admin
    .from("posts")
    .update({ status: "draft" })
    .eq("instagram_account_id", acc.id)
    .eq("status", "scheduled")
    .select("id");
  if (postsError) throw new Error("Não foi possível ajustar os agendamentos desta conta.");

  // Revoga o acesso guardado: sem o token, a plataforma não acessa mais a conta.
  const { error: secretError } = await admin.from("instagram_account_secrets").delete().eq("account_id", acc.id);
  if (secretError) throw new Error("Não foi possível revogar o acesso desta conta.");

  // Exclui a conta. Posts publicados ficam no histórico, sem conta vinculada.
  const { error } = await admin.from("instagram_accounts").delete().eq("id", acc.id);
  if (error) throw new Error("Não foi possível excluir a conta.");

  return { ok: true, unscheduled: unscheduled?.length ?? 0 };
});
