import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ChevronLeft, ChevronRight, Filter, Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PostComposer } from "@/components/post-composer";
import { MediaThumb } from "@/components/media-thumb";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { usePosts, useAccounts, type PostRow } from "@/hooks/use-posts";
import { POST_TYPE_LABEL, formatDate, formatDateTime, formatTime } from "@/lib/format";
import { CONFLICT_WINDOW_MINUTES, conflictsForDate, findConflicts } from "@/lib/conflicts";

function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function timeKey(value?: string | null) {
  const d = value ? new Date(value) : new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}


function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setDate(x.getDate() - x.getDay());
  x.setHours(0, 0, 0, 0);
  return x;
}

function CalendarPage() {
  const { data: ws } = useWorkspace();
  const { data: posts = [] } = usePosts(ws?.workspaceId);
  const { data: accounts = [] } = useAccounts(ws?.workspaceId);
  const [view, setView] = useState<"month" | "week">("month");
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [conflictAccount, setConflictAccount] = useState<string>("all");
  const [conflictFrom, setConflictFrom] = useState("");
  const [conflictTo, setConflictTo] = useState("");
  const [cursor, setCursor] = useState(new Date());
  const [composer, setComposer] = useState<{ open: boolean; date?: string; id?: string }>({ open: false });
  const [detail, setDetail] = useState<PostRow | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [reschedule, setReschedule] = useState<{ post: PostRow; date: string; time: string } | null>(null);
  const queryClient = useQueryClient();

  const canDrag = (p: PostRow) => p.status !== "published" && p.status !== "processing";

  const saveSchedule = useMutation({
    mutationFn: async ({ id, iso }: { id: string; iso: string }) => {
      const { error } = await supabase.from("posts").update({ scheduled_at: iso }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setReschedule(null);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast.success("Publicação reagendada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function handleDrop(day: Date) {
    setOverDay(null);
    const post = posts.find((p) => p.id === dragId);
    setDragId(null);
    if (!post || !canDrag(post)) return;
    setReschedule({ post, date: dateKey(day), time: timeKey(post.scheduled_at) });
  }

  const days = useMemo(() => {
    if (view === "week") {
      const start = startOfWeek(cursor);
      return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [view, cursor]);

  const conflicts = useMemo(() => findConflicts(posts), [posts]);

  const conflictPosts = useMemo(() => {
    if (!onlyConflicts) return null;
    return posts.filter((p) => {
      if (!conflicts.has(p.id)) return false;
      if (conflictAccount !== "all" && p.instagram_account_id !== conflictAccount) return false;
      if (conflictFrom || conflictTo) {
        if (!p.scheduled_at) return false;
        const key = dateKey(new Date(p.scheduled_at));
        if (conflictFrom && key < conflictFrom) return false;
        if (conflictTo && key > conflictTo) return false;
      }
      return true;
    });
  }, [posts, conflicts, onlyConflicts, conflictAccount, conflictFrom, conflictTo]);

  const byDay = useMemo(() => {
    const source = onlyConflicts ? (conflictPosts ?? []) : posts;
    const map = new Map<string, PostRow[]>();
    source.forEach((p) => {
      if (!p.scheduled_at) return;
      const key = new Date(p.scheduled_at).toDateString();
      map.set(key, [...(map.get(key) ?? []), p]);
    });
    return map;
  }, [posts, conflictPosts, onlyConflicts]);

  const rescheduleConflicts = useMemo(() => {
    if (!reschedule?.date || !reschedule?.time) return [];
    return conflictsForDate(
      posts,
      reschedule.post.instagram_account_id,
      new Date(`${reschedule.date}T${reschedule.time}:00`),
      reschedule.post.id,
    );
  }, [posts, reschedule]);

  function shift(dir: -1 | 1) {
    const next = new Date(cursor);
    if (view === "month") next.setMonth(next.getMonth() + dir);
    else next.setDate(next.getDate() + dir * 7);
    setCursor(next);
  }

  return (
    <AppShell
      title="Calendário"
      actions={
        <Button size="sm" onClick={() => setComposer({ open: true })}>
          <Plus className="mr-1.5 h-4 w-4" /> Nova publicação
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => shift(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <p className="min-w-40 text-center text-sm font-medium capitalize">
            {cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
          </p>
          <Button variant="outline" size="icon" onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex gap-2">
          <Button
            variant={onlyConflicts ? "default" : "outline"}
            size="sm"
            disabled={conflicts.size === 0}
            title={conflicts.size === 0 ? "Nenhum conflito detectado" : undefined}
            onClick={() => setOnlyConflicts((v) => !v)}
          >
            <Filter className="mr-1.5 h-4 w-4" /> Somente conflitos
          </Button>
          <Button variant={view === "month" ? "default" : "outline"} size="sm" onClick={() => setView("month")}>
            Mensal
          </Button>
          <Button variant={view === "week" ? "default" : "outline"} size="sm" onClick={() => setView("week")}>
            Semanal
          </Button>
        </div>
      </div>

      {conflicts.size > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p className="flex-1">
            {conflicts.size} publicação(ões) da mesma conta estão agendadas com menos de{" "}
            {CONFLICT_WINDOW_MINUTES} minutos de intervalo. Elas aparecem destacadas no calendário.
          </p>
          <Button
            variant={onlyConflicts ? "default" : "outline"}
            size="sm"
            onClick={() => setOnlyConflicts((v) => !v)}
          >
            {onlyConflicts ? "Mostrar todas" : "Ver apenas conflitos"}
          </Button>
        </div>
      )}

      {onlyConflicts && (
        <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface px-4 py-3">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Conta</label>
            <select
              value={conflictAccount}
              onChange={(e) => setConflictAccount(e.target.value)}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary"
            >
              <option value="all">Todas as contas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  @{a.username}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">De</label>
            <Input type="date" value={conflictFrom} onChange={(e) => setConflictFrom(e.target.value)} className="w-40" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Até</label>
            <Input type="date" value={conflictTo} onChange={(e) => setConflictTo(e.target.value)} className="w-40" />
          </div>
          {(conflictAccount !== "all" || conflictFrom || conflictTo) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setConflictAccount("all");
                setConflictFrom("");
                setConflictTo("");
              }}
            >
              Limpar filtros
            </Button>
          )}
          <p className="ml-auto self-center text-xs text-muted-foreground">
            {conflictPosts?.length ?? 0} publicação(ões) com conflito neste filtro
          </p>
        </div>
      )}

      <div className="panel overflow-hidden">
        <div className="grid grid-cols-7 border-b border-border bg-surface text-center text-[11px] uppercase text-muted-foreground">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
            <span key={d} className="py-2">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const items = byDay.get(day.toDateString()) ?? [];
            const outside = view === "month" && day.getMonth() !== cursor.getMonth();
            const today = day.toDateString() === new Date().toDateString();
            return (
              <div
                key={day.toISOString()}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  setOverDay(day.toDateString());
                }}
                onDragLeave={() => setOverDay((d) => (d === day.toDateString() ? null : d))}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(day);
                }}
                className={`min-h-28 border-b border-r border-border p-1.5 transition ${outside ? "opacity-40" : ""} ${view === "week" ? "min-h-64" : ""} ${overDay === day.toDateString() ? "bg-primary/10 ring-1 ring-inset ring-primary/50" : ""}`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className={`text-xs ${today ? "rounded bg-primary px-1.5 py-0.5 font-semibold text-primary-foreground" : "text-muted-foreground"}`}>
                    {day.getDate()}
                  </span>
                  <button
                    onClick={() =>
                      setComposer({
                        open: true,
                        date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
                      })
                    }
                    className="text-muted-foreground opacity-0 transition hover:text-primary group-hover:opacity-100 sm:opacity-100"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
                <div className="space-y-1">
                  {items.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setDetail(p)}
                      draggable={canDrag(p)}
                      onDragStart={(e) => {
                        setDragId(p.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverDay(null);
                      }}
                      title={
                        conflicts.has(p.id)
                          ? `Conflito: outra publicação de @${p.instagram_accounts?.username} em menos de ${CONFLICT_WINDOW_MINUTES} minutos`
                          : canDrag(p)
                            ? "Arraste para outro dia para reagendar"
                            : undefined
                      }
                      className={`flex w-full items-center gap-1.5 rounded-md border bg-surface px-1.5 py-1 text-left hover:border-primary/50 ${conflicts.has(p.id) ? "border-warning/60 bg-warning/10" : "border-border"} ${canDrag(p) ? "cursor-grab active:cursor-grabbing" : ""} ${dragId === p.id ? "opacity-50" : ""}`}
                    >
                      <MediaThumb path={p.media[0]?.media_url} mediaType={p.media[0]?.media_type} className="h-6 w-6" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-medium">
                          {formatTime(p.scheduled_at)} @{p.instagram_accounts?.username}
                        </span>
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {POST_TYPE_LABEL[p.post_type]}
                        </span>
                      </span>
                      {conflicts.has(p.id) && <AlertTriangle className="h-3 w-3 shrink-0 text-warning" />}
                      <span className={`h-2 w-2 shrink-0 rounded-full ${p.status === "published" ? "bg-success" : p.status === "failed" ? "bg-destructive" : "bg-primary"}`} />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Detalhes da publicação</DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="space-y-3 text-sm">
              <MediaThumb path={detail.media[0]?.media_url} mediaType={detail.media[0]?.media_type} className="h-40 w-full" />
              <p>
                <span className="text-muted-foreground">Conta:</span> @{detail.instagram_accounts?.username}
              </p>
              <p>
                <span className="text-muted-foreground">Tipo:</span> {POST_TYPE_LABEL[detail.post_type]}
              </p>
              <p>
                <span className="text-muted-foreground">Agendamento:</span> {formatDateTime(detail.scheduled_at)}
              </p>
              <StatusBadge status={detail.status} />
              <p className="whitespace-pre-wrap text-muted-foreground">{detail.caption}</p>
              {detail.status !== "published" && (
                <Button
                  size="sm"
                  onClick={() => {
                    setComposer({ open: true, id: detail.id });
                    setDetail(null);
                  }}
                >
                  Editar publicação
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!reschedule} onOpenChange={(v) => !v && setReschedule(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reagendar publicação</DialogTitle>
            <DialogDescription>
              {reschedule
                ? `@${reschedule.post.instagram_accounts?.username ?? "conta"} — de ${formatDateTime(reschedule.post.scheduled_at)} para ${formatDate(`${reschedule.date}T00:00:00`)}.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {reschedule && (
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="date"
                value={reschedule.date}
                onChange={(e) => setReschedule({ ...reschedule, date: e.target.value })}
              />
              <Input
                type="time"
                value={reschedule.time}
                onChange={(e) => setReschedule({ ...reschedule, time: e.target.value })}
              />
            </div>
          )}
          {rescheduleConflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <p>
                Já existe outra publicação desta conta em {formatDateTime(rescheduleConflicts[0]!.scheduled_at)} —
                menos de {CONFLICT_WINDOW_MINUTES} minutos de diferença. Você pode confirmar mesmo assim.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReschedule(null)}>
              Cancelar
            </Button>
            <Button
              disabled={saveSchedule.isPending || !reschedule?.date || !reschedule?.time}
              onClick={() =>
                reschedule &&
                saveSchedule.mutate({
                  id: reschedule.post.id,
                  iso: new Date(`${reschedule.date}T${reschedule.time}:00`).toISOString(),
                })
              }
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PostComposer
        open={composer.open}
        onOpenChange={(v) => setComposer({ open: v })}
        postId={composer.id ?? null}
        defaultDate={composer.date ?? null}
      />
    </AppShell>
  );
}

export default CalendarPage;
