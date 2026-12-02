import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, MessageSquare, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApprovalBadge } from "@/components/status-badge";
import { MediaThumb } from "@/components/media-thumb";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { formatDateTime } from "@/lib/format";
import type { PostRow } from "@/hooks/use-posts";

const KIND_LABEL: Record<string, string> = {
  comment: "Comentário",
  approval: "Aprovou",
  change_request: "Solicitou alterações",
  submission: "Enviou para aprovação",
};

export function ReviewDialog({
  post,
  onOpenChange,
}: {
  post: PostRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const canReview = ws?.role === "admin" || ws?.role === "editor";

  const { data: comments = [] } = useQuery({
    queryKey: ["post-comments", post?.id],
    enabled: !!post?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("post_comments")
        .select("*")
        .eq("post_id", post!.id)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const act = useMutation({
    mutationFn: async (kind: "comment" | "approval" | "change_request") => {
      if (!ws || !post) throw new Error("Publicação indisponível");
      if (kind === "comment" && !body.trim()) throw new Error("Escreva um comentário");

      const { error: cErr } = await supabase.from("post_comments").insert({
        post_id: post.id,
        workspace_id: ws.workspaceId,
        user_id: ws.userId,
        author_name: ws.name || ws.email,
        body: body.trim(),
        kind,
      });
      if (cErr) throw cErr;

      if (kind !== "comment") {
        const { error } = await supabase
          .from("posts")
          .update({
            approval_status: kind === "approval" ? "approved" : "changes_requested",
            approval_reviewed_by: ws.userId,
            approval_reviewed_at: new Date().toISOString(),
          })
          .eq("id", post.id);
        if (error) throw error;
      }
      return kind;
    },
    onSuccess: (kind) => {
      setBody("");
      queryClient.invalidateQueries({ queryKey: ["post-comments", post?.id] });
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast.success(
        kind === "approval"
          ? "Publicação aprovada"
          : kind === "change_request"
            ? "Alterações solicitadas"
            : "Comentário enviado",
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!post} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Revisão da publicação</DialogTitle>
        </DialogHeader>
        {post && (
          <div className="space-y-4 text-sm">
            <div className="flex gap-3">
              <MediaThumb
                path={post.media[0]?.media_url}
                mediaType={post.media[0]?.media_type}
                className="h-20 w-20 shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <p className="font-medium">@{post.instagram_accounts?.username ?? "—"}</p>
                <p className="text-xs text-muted-foreground">{formatDateTime(post.scheduled_at)}</p>
                <ApprovalBadge status={post.approval_status} />
              </div>
            </div>

            <p className="whitespace-pre-wrap rounded-lg border border-border bg-surface/40 p-3 text-muted-foreground">
              {post.caption || "Sem legenda."}
            </p>

            <div className="space-y-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Histórico</p>
              {comments.map((c) => (
                <div key={c.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">{c.author_name ?? "Membro"}</span>
                    <span className="text-[11px] text-muted-foreground">{formatDateTime(c.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-primary">{KIND_LABEL[c.kind] ?? c.kind}</p>
                  {c.body && <p className="mt-1 whitespace-pre-wrap">{c.body}</p>}
                </div>
              ))}
              {!comments.length && (
                <p className="text-xs text-muted-foreground">Nenhum comentário de revisão ainda.</p>
              )}
            </div>

            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Escreva um comentário para a equipe..."
              rows={3}
            />

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={act.isPending} onClick={() => act.mutate("comment")}>
                <MessageSquare className="mr-1.5 h-4 w-4" /> Comentar
              </Button>
              {canReview && (
                <>
                  <Button size="sm" disabled={act.isPending} onClick={() => act.mutate("approval")}>
                    <CheckCircle2 className="mr-1.5 h-4 w-4" /> Aprovar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={act.isPending}
                    onClick={() => act.mutate("change_request")}
                  >
                    <RotateCcw className="mr-1.5 h-4 w-4" /> Solicitar alterações
                  </Button>
                </>
              )}
            </div>
            {!canReview && (
              <p className="text-xs text-muted-foreground">
                Apenas administradores e editores podem aprovar ou solicitar alterações.
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
