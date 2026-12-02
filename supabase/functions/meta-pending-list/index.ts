// meta-pending-list: contas descobertas na autorização (sem tokens) e o status de vínculo de cada uma.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { decideLink, loadPending, relevantLinks, requireManager } from "../_shared/link-rules.ts";

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = z.object({ nonce: z.string().min(10).max(100) }).parse(await readBody(req));

  const pending = await loadPending(admin, data.nonce, userId);
  if (!pending) return { clientName: null, accounts: [] };
  await requireManager(supabase, pending.workspace_id, userId, "Sem permissão para conectar contas.");

  const accs = pending.accounts;
  const [{ data: client }, { data: existing }] = await Promise.all([
    admin.from("clients").select("name").eq("id", pending.client_id).maybeSingle(),
    admin
      .from("instagram_accounts")
      .select("id, workspace_id, client_id, instagram_user_id, auth_provider, clients(name)")
      .in(
        "instagram_user_id",
        accs.map((a) => a.instagram_user_id),
      ),
  ]);

  type Row = {
    id: string;
    workspace_id: string;
    client_id: string | null;
    instagram_user_id: string;
    auth_provider: string | null;
    clients: { name?: string } | null;
  };
  const rows = (existing ?? []) as unknown as Row[];

  return {
    clientName: client?.name ?? null,
    accounts: accs.map((a) => {
      const ex = rows
        .filter((e) => e.instagram_user_id === a.instagram_user_id)
        .map((e) => ({
          id: e.id,
          workspace_id: e.workspace_id,
          client_id: e.client_id,
          clientName: e.clients?.name ?? null,
          auth_provider: e.auth_provider,
        }));
      const d = decideLink(pending.workspace_id, pending.client_id, relevantLinks(pending.workspace_id, pending.auth_provider, ex));
      const note =
        d.action === "refresh"
          ? "Já conectada a este cliente: a autorização será renovada."
          : d.action === "refresh_keep_client"
            ? `Já vinculada ao cliente ${d.clientName ?? "outro"}: a autorização será renovada sem trocar o cliente.`
            : d.action === "reject_other_workspace"
              ? "Esta conta já está conectada em outra equipe."
              : null;
      return { ...a, status: d.action, note };
    }),
  };
});
