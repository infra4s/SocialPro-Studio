// decide-external: (público, por token) decisão do cliente sobre uma publicação dele.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { isTokenShape } from "../_shared/tokens.ts";
import { resolveLink } from "../_shared/approval-link.ts";

const Input = z.object({
  token: z.string().refine(isTokenShape, "invalid token"),
  postId: z.string().uuid(),
  decision: z.enum(["approved", "changes_requested"]),
  comment: z.string().trim().max(2000).optional(),
});

serve(async (req) => {
  const data = Input.parse(await readBody(req));
  if (data.decision === "changes_requested" && !data.comment) throw new Error("Descreva o ajuste necessário.");
  const admin = adminClient();
  const link = await resolveLink(admin, data.token);
  if (!link) throw new Error("Link inválido ou revogado.");

  const { data: post } = await admin
    .from("posts")
    .select("id, approval_status, instagram_accounts!inner(client_id)")
    .eq("id", data.postId)
    .eq("workspace_id", link.workspace_id)
    .eq("instagram_accounts.client_id", link.client_id)
    .maybeSingle();
  if (!post || post.approval_status === "not_required") throw new Error("Publicação não encontrada.");

  const { error } = await admin
    .from("posts")
    .update({ approval_status: data.decision, approval_reviewed_at: new Date().toISOString() })
    .eq("id", post.id);
  if (error) throw new Error("Não foi possível registrar a decisão.");

  const clientName = link.clients?.name ?? "Cliente";
  await admin.from("post_comments").insert({
    post_id: post.id,
    workspace_id: link.workspace_id,
    user_id: link.created_by,
    author_name: `${clientName} (cliente)`,
    body: data.comment || (data.decision === "approved" ? "Aprovado pelo cliente." : "Ajuste solicitado pelo cliente."),
    kind: data.decision === "approved" ? "approval" : "change_request",
    is_external: true,
  });
  return { ok: true };
});
