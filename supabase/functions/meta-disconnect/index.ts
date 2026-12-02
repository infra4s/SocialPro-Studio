// meta-disconnect: remove o token e marca a conta como desconectada.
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
    throw new Error("Apenas administradores e gestores podem desconectar contas.");
  }
  await admin.from("instagram_account_secrets").delete().eq("account_id", acc.id);
  await admin.from("instagram_accounts").update({ connection_status: "disconnected" }).eq("id", acc.id);
  return { ok: true };
});
