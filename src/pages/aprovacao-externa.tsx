import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Facebook, ImageIcon, Instagram, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useParams } from "react-router-dom";
import { decideExternal, getExternalApproval } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";


const TABS = [
  { k: "pending", l: "Em aprovação" },
  { k: "approved", l: "Aprovados" },
  { k: "changes_requested", l: "Em ajuste" },
] as const;
const TYPE: Record<string, string> = { post: "Post", carousel: "Carrossel", reel: "Reels", story: "Story" };

function ExternalApprovalPage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ext-approval", token], queryFn: () => getExternalApproval({ token }), retry: false });
  const [tab, setTab] = useState<(typeof TABS)[number]["k"]>("pending");
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [comment, setComment] = useState("");

  const m = useMutation({
    mutationFn: (v: { postId: string; decision: "approved" | "changes_requested"; comment?: string }) => decideExternal({ token, ...v }),
    onSuccess: (_r, v) => {
      toast.success(v.decision === "approved" ? "Publicação aprovada" : "Ajuste enviado para a equipe");
      setAdjusting(null);
      setComment("");
      qc.invalidateQueries({ queryKey: ["ext-approval", token] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) return <div className="min-h-screen bg-background p-8 text-sm text-muted-foreground">Carregando...</div>;
  if (!q.data?.ok)
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="panel max-w-sm p-6 text-center text-sm">Este link de aprovação é inválido ou foi revogado.</div>
      </div>
    );

  const { clientName, posts } = q.data;
  const list = posts.filter((p) => p.status === tab);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border px-4 py-5">
        <div className="mx-auto max-w-xl">
          <p className="text-xs text-muted-foreground">Aprovação de publicações</p>
          <h1 className="text-xl font-semibold">{clientName}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-5">
        <div className="mb-5 flex gap-2 overflow-x-auto">
          {TABS.map((t) => (
            <Button key={t.k} size="sm" variant={tab === t.k ? "default" : "outline"} onClick={() => setTab(t.k)}>
              {t.l} ({posts.filter((p) => p.status === t.k).length})
            </Button>
          ))}
        </div>
        <div className="space-y-6">
          {list.length === 0 && <div className="panel p-8 text-center text-sm text-muted-foreground">Nenhuma publicação nesta guia.</div>}
          {list.map((p) => (
            <article key={p.id} className="panel overflow-hidden">
              <div className="flex items-center gap-3 p-3">
                {p.account.picture ? (
                  <img src={p.account.picture} alt="" className="h-9 w-9 rounded-full object-cover" />
                ) : (
                  <div className="h-9 w-9 rounded-full bg-muted" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">@{p.account.username}</p>
                  {p.location && <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{p.location}</p>}
                </div>
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Instagram className="h-4 w-4" aria-label="Instagram" />
                  {p.facebook && <Facebook className="h-4 w-4" aria-label="Facebook" />}
                </div>
              </div>
              <div className="flex snap-x snap-mandatory overflow-x-auto bg-muted">
                {p.media.length === 0 && (
                  <div className="flex aspect-square w-full items-center justify-center text-muted-foreground"><ImageIcon className="h-8 w-8" /></div>
                )}
                {p.media.map((md, i) =>
                  md.url ? (
                    (md.type ?? "").startsWith("video") ? (
                      <video key={i} src={md.url} controls className="aspect-square w-full shrink-0 snap-center object-cover" />
                    ) : (
                      <img key={i} src={md.url} alt="" className="aspect-square w-full shrink-0 snap-center object-cover" />
                    )
                  ) : null,
                )}
              </div>
              <div className="space-y-2 p-4 text-sm">
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <span className="rounded bg-secondary px-2 py-0.5">{TYPE[p.postType] ?? p.postType}</span>
                  {p.media.length > 1 && <span>{p.media.length} mídias</span>}
                  {p.scheduledAt && (
                    <span>{new Date(p.scheduledAt).toLocaleString("pt-BR", { timeZone: p.timezone, dateStyle: "short", timeStyle: "short" })}</span>
                  )}
                </div>
                <p className="whitespace-pre-wrap"><strong>{p.account.username}</strong> {p.caption}</p>
                {p.hashtags && <p className="text-primary">{p.hashtags}</p>}
              </div>
              {adjusting === p.id ? (
                <div className="space-y-2 border-t border-border p-4">
                  <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="O que precisa ser ajustado?" maxLength={2000} />
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => setAdjusting(null)}>Cancelar</Button>
                    <Button className="flex-1 bg-warning text-warning-foreground hover:bg-warning/90" disabled={!comment.trim() || m.isPending}
                      onClick={() => m.mutate({ postId: p.id, decision: "changes_requested", comment })}>Enviar ajuste</Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 border-t border-border p-4">
                  <Button className={cn("bg-success text-success-foreground hover:bg-success/90")} disabled={m.isPending || p.status === "approved"}
                    onClick={() => m.mutate({ postId: p.id, decision: "approved" })}>Aprovado</Button>
                  <Button className="bg-warning text-warning-foreground hover:bg-warning/90" disabled={m.isPending}
                    onClick={() => { setAdjusting(p.id); setComment(""); }}>Ajustar</Button>
                </div>
              )}
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}

export default ExternalApprovalPage;
