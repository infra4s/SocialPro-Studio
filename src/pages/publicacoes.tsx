import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Eye, MessageSquare, Pencil, Plus, RotateCcw, Trash2, Upload, XCircle } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PostComposer } from "@/components/post-composer";
import { BulkImportDialog } from "@/components/bulk-import-dialog";
import { MediaThumb } from "@/components/media-thumb";
import { ReviewDialog } from "@/components/review-dialog";
import { ApprovalBadge, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAccounts, usePosts, type PostRow } from "@/hooks/use-posts";
import { POST_TYPE_LABEL, STATUS_LABEL, formatDate, formatDateTime, formatTime } from "@/lib/format";
import { canDeletePost, canManageMedia } from "@/lib/deletion-rules";


const TABS = ["all", "draft", "pending_approval", "scheduled", "published", "failed"] as const;

function PostsPage() {
  const { data: ws } = useWorkspace();
  const { data: posts = [] } = usePosts(ws?.workspaceId);
  const { data: accounts = [] } = useAccounts(ws?.workspaceId);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<(typeof TABS)[number]>("all");
  const [account, setAccount] = useState("all");
  const [type, setType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [composer, setComposer] = useState<{ open: boolean; id?: string }>({ open: false });
  const [importOpen, setImportOpen] = useState(false);
  const [detail, setDetail] = useState<PostRow | null>(null);
  const [review, setReview] = useState<PostRow | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<{ kind: "approval" | "change_request" } | null>(null);
  const [bulkNote, setBulkNote] = useState("");
  const canReview = ws?.role === "admin" || ws?.role === "editor";

  const filtered = useMemo(
    () =>
      posts.filter((p) => {
        if (tab === "pending_approval") {
          if (p.approval_status !== "pending") return false;
        } else if (tab !== "all" && p.status !== tab) return false;
        if (account !== "all" && p.instagram_account_id !== account) return false;
        if (type !== "all" && p.post_type !== type) return false;
        if (from && (!p.scheduled_at || new Date(p.scheduled_at) < new Date(`${from}T00:00:00`))) return false;
        if (to && (!p.scheduled_at || new Date(p.scheduled_at) > new Date(`${to}T23:59:59`))) return false;
        return true;
      }),
    [posts, tab, account, type, from, to],
  );

  const isSelectable = (p: PostRow) =>
    p.status !== "published" && p.status !== "processing" && p.approval_status !== "not_required";
  const selectableIds = useMemo(() => filtered.filter(isSelectable).map((p) => p.id), [filtered]);
  const allSelectableSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selected.includes(id));

  const update = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "draft" }) => {
      const { error } = await supabase.from("posts").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast.success("Publicação atualizada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkReview = useMutation({
    mutationFn: async ({ kind, ids }: { kind: "approval" | "change_request"; ids: string[] }) => {
      if (!ws) throw new Error("Workspace indisponível");
      if (!ids.length) throw new Error("Selecione ao menos uma publicação");

      const { error: cErr } = await supabase.from("post_comments").insert(
        ids.map((id) => ({
          post_id: id,
          workspace_id: ws.workspaceId,
          user_id: ws.userId,
          author_name: ws.name || ws.email,
          body: bulkNote.trim(),
          kind,
        })),
      );
      if (cErr) throw cErr;

      const { error } = await supabase
        .from("posts")
        .update({
          approval_status: kind === "approval" ? "approved" : "changes_requested",
          approval_reviewed_by: ws.userId,
          approval_reviewed_at: new Date().toISOString(),
        })
        .in("id", ids);
      if (error) throw error;
      return { kind, count: ids.length };
    },
    onSuccess: ({ kind, count }) => {
      setBulk(null);
      setBulkNote("");
      setSelected([]);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["post-comments"] });
      toast.success(
        kind === "approval"
          ? `${count} publicação(ões) aprovada(s)`
          : `${count} publicação(ões) devolvida(s) para alterações`,
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const post = posts.find((p) => p.id === id);
      if (!post || !canDeletePost(ws, post)) throw new Error("Você não tem permissão para excluir esta publicação.");
      const { data, error } = await supabase.from("posts").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("A publicação não foi excluída. Verifique sua permissão.");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast.success("Publicação excluída");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AppShell
      title="Publicações"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
            <Upload className="mr-1.5 h-4 w-4" /> Importar em lote
          </Button>
          <Button size="sm" onClick={() => setComposer({ open: true })}>
            <Plus className="mr-1.5 h-4 w-4" /> Nova publicação
          </Button>
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} onClick={() => setTab(t)}>
            {t === "all" ? "Todas" : t === "pending_approval" ? "Aguardando aprovação" : STATUS_LABEL[t]}
          </Button>
        ))}
      </div>

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select value={account} onValueChange={setAccount}>
          <SelectTrigger>
            <SelectValue placeholder="Conta" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as contas</SelectItem>
            {accounts.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                @{a.username}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger>
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os formatos</SelectItem>
            {Object.entries(POST_TYPE_LABEL).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {canReview && selected.length > 0 && (
        <div className="panel mb-4 flex flex-wrap items-center gap-3 px-4 py-3">
          <span className="text-sm">{selected.length} selecionada(s)</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setBulk({ kind: "approval" })}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Aprovar selecionadas
            </Button>
            <Button size="sm" variant="outline" onClick={() => setBulk({ kind: "change_request" })}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Devolver para alterações
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
              Limpar seleção
            </Button>
          </div>
        </div>
      )}

      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
            <tr>
              {canReview && (
                <th className="px-4 py-3">
                  <Checkbox
                    checked={allSelectableSelected}
                    onCheckedChange={(v) =>
                      setSelected(v === true ? selectableIds : [])
                    }
                    aria-label="Selecionar todas"
                    disabled={!selectableIds.length}
                  />
                </th>
              )}
              <th className="px-4 py-3">Mídia</th>
              <th className="px-4 py-3">Conta</th>
              <th className="px-4 py-3">Formato</th>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Horário</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Aprovação</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-surface/60">
                {canReview && (
                  <td className="px-4 py-2">
                    <Checkbox
                      checked={selected.includes(p.id)}
                      disabled={!isSelectable(p)}
                      aria-label="Selecionar publicação"
                      onCheckedChange={(v) =>
                        setSelected((prev) =>
                          v === true ? [...new Set([...prev, p.id])] : prev.filter((id) => id !== p.id),
                        )
                      }
                    />
                  </td>
                )}
                <td className="px-4 py-2">
                  <MediaThumb path={p.media[0]?.media_url} mediaType={p.media[0]?.media_type} className="h-10 w-10" />
                </td>
                <td className="px-4 py-2">@{p.instagram_accounts?.username ?? "—"}</td>
                <td className="px-4 py-2">{POST_TYPE_LABEL[p.post_type]}</td>
                <td className="px-4 py-2">{formatDate(p.scheduled_at)}</td>
                <td className="px-4 py-2">{formatTime(p.scheduled_at)}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={p.status} />
                </td>
                <td className="px-4 py-2">
                  <ApprovalBadge status={p.approval_status} />
                </td>
                <td className="px-4 py-2">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => setDetail(p)} title="Visualizar">
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setReview(p)} title="Revisar e comentar">
                      <MessageSquare className="h-4 w-4" />
                    </Button>
                    {p.status !== "published" && canManageMedia(ws, p) && (
                      <>
                        <Button variant="ghost" size="icon" onClick={() => setComposer({ open: true, id: p.id })} title="Editar / reagendar">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {p.status === "scheduled" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Cancelar agendamento"
                            onClick={() => update.mutate({ id: p.id, status: "draft" })}
                          >
                            <XCircle className="h-4 w-4" />
                          </Button>
                        )}
                      </>
                    )}
                    {canDeletePost(ws, p) && (
                      <Button variant="ghost" size="icon" disabled={remove.isPending} onClick={() => remove.mutate(p.id)} title="Excluir">
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={canReview ? 9 : 8} className="px-4 py-12 text-center text-muted-foreground">
                  Nenhuma publicação encontrada com esses filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Publicação</DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="space-y-3 text-sm">
              <MediaThumb path={detail.media[0]?.media_url} mediaType={detail.media[0]?.media_type} className="h-48 w-full" />
              <p>@{detail.instagram_accounts?.username}</p>
              <p className="text-muted-foreground">{formatDateTime(detail.scheduled_at)}</p>
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={detail.status} />
                <ApprovalBadge status={detail.approval_status} />
              </div>
              <p className="whitespace-pre-wrap">{detail.caption}</p>
              {detail.hashtags && <p className="text-info">{detail.hashtags}</p>}
              {detail.error_message && (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-destructive">
                  {detail.error_message}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!bulk} onOpenChange={(v) => !v && setBulk(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {bulk?.kind === "approval" ? "Aprovar publicações" : "Devolver para alterações"}
            </DialogTitle>
            <DialogDescription>
              {bulk?.kind === "approval"
                ? `Você vai aprovar ${selected.length} publicação(ões). A ação fica registrada no histórico de cada uma.`
                : `Você vai devolver ${selected.length} publicação(ões) para alterações. A ação fica registrada no histórico de cada uma.`}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={bulkNote}
            onChange={(e) => setBulkNote(e.target.value)}
            rows={3}
            placeholder={
              bulk?.kind === "approval"
                ? "Comentário opcional para a equipe..."
                : "Explique o que precisa ser ajustado..."
            }
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulk(null)}>
              Cancelar
            </Button>
            <Button
              disabled={bulkReview.isPending}
              onClick={() => bulk && bulkReview.mutate({ kind: bulk.kind, ids: selected })}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReviewDialog post={review} onOpenChange={(v) => !v && setReview(null)} />

      <PostComposer open={composer.open} onOpenChange={(v) => setComposer({ open: v })} postId={composer.id ?? null} />
      <BulkImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </AppShell>
  );
}

export default PostsPage;
