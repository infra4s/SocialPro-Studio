// meta-publish: publica agora uma publicação agendada e aprovada.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { claimPost, publishPost } from "../_shared/meta.ts";

serve(async (req) => {
  const { userId, supabase, admin } = await requireUser(req);
  const data = z.object({ postId: z.string().uuid() }).parse(await readBody(req));

  // RLS valida participação ativa no workspace e acesso à conta.
  const { data: post } = await supabase
    .from("posts")
    .select("id, status, approval_status, workspace_id")
    .eq("id", data.postId)
    .maybeSingle();
  if (!post) throw new Error("Publicação não encontrada.");

  const { data: me } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", post.workspace_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!me) throw new Error("Sem permissão para publicar.");
  if (post.approval_status === "pending" || post.approval_status === "changes_requested") {
    throw new Error("Esta publicação precisa ser aprovada antes de ser publicada.");
  }
  if (!(await claimPost(admin, post.id))) throw new Error("Publicação não está agendada ou já está em processamento.");
  return publishPost(admin, post.id);
});
