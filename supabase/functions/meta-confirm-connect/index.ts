// meta-confirm-connect: grava somente as contas escolhidas, aplicando as regras de vínculo.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { decideLink, loadPending, requireManager } from "../_shared/link-rules.ts";

const Input = z.object({ nonce: z.string().min(10).max(100), igUserIds: z.array(z.string().max(64)).max(100) });

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = Input.parse(await readBody(req));

  const pending = await loadPending(admin, data.nonce, userId);
  if (!pending) throw new Error("A autorização expirou. Conecte novamente.");
  await requireManager(supabase, pending.workspace_id, userId, "Sem permissão para conectar contas.");

  // Uso único: remove o pendente antes de gravar.
  await admin.from("meta_pending_connections").delete().eq("nonce", pending.nonce);

  const chosen = pending.accounts.filter((a) => data.igUserIds.includes(a.instagram_user_id));
  const nowIso = new Date().toISOString();
  let linked = 0;
  const skipped: string[] = [];

  for (const a of chosen) {
    const { data: existing } = await admin
      .from("instagram_accounts")
      .select("id, workspace_id, client_id")
      .eq("instagram_user_id", a.instagram_user_id);
    const d = decideLink(pending.workspace_id, pending.client_id, existing ?? []);
    if (d.action === "reject_other_workspace") {
      skipped.push(a.username);
      continue;
    }
    const row = {
      username: a.username,
      name: a.name,
      profile_picture: a.profile_picture,
      facebook_page_id: a.facebook_page_id,
      facebook_page_name: a.facebook_page_name,
      auth_provider: pending.auth_provider,
      connection_status: "connected",
      token_expires_at: pending.token_expires_at,
      permissions: pending.permissions,
      last_sync_at: nowIso,
    };
    let accountId: string | null = null;
    if (d.action === "insert") {
      const { data: ins } = await admin
        .from("instagram_accounts")
        .insert({
          ...row,
          workspace_id: pending.workspace_id,
          instagram_user_id: a.instagram_user_id,
          client_id: pending.client_id,
          connected_at: nowIso,
        })
        .select("id")
        .single();
      accountId = ins?.id ?? null;
    } else {
      const patch = d.action === "refresh" ? { ...row, client_id: pending.client_id } : row;
      const { error } = await admin.from("instagram_accounts").update(patch).eq("id", d.accountId);
      if (!error) accountId = d.accountId;
    }
    if (!accountId) continue;
    await admin.from("instagram_account_secrets").upsert({
      account_id: accountId,
      access_token: pending.user_token,
      facebook_page_token: null,
      updated_at: nowIso,
    });
    linked++;
  }
  return { linked, skipped };
});
