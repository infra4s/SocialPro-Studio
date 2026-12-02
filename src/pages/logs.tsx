import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { classifyLog, fetchWorkspaceLogs, LOG_KIND_LABEL, type LogKind } from "@/lib/workspace-logs";
import { formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";


const FILTERS = [
  { k: "all", l: "Todos" },
  { k: "post", l: "Publicações" },
  { k: "user", l: "Usuários" },
  { k: "system", l: "Sistema" },
  { k: "error", l: "Erros" },
] as const;

const KIND_BORDER: Record<LogKind, string> = {
  error: "border-l-destructive",
  post: "border-l-success",
  user: "border-l-info",
  system: "border-l-primary",
};

const KIND_BADGE: Record<LogKind, string> = {
  error: "bg-destructive/15 text-destructive",
  post: "bg-success/15 text-success",
  user: "bg-info/15 text-info",
  system: "bg-primary/15 text-primary",
};

function HistoryPage() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["k"]>("all");
  const [q, setQ] = useState("");
  const { data: ws } = useWorkspace();
  const { data = [], isLoading, error } = useQuery({
    queryKey: ["activity_logs", ws?.workspaceId, ws?.role],
    enabled: !!ws?.workspaceId && ws.role === "admin",
    queryFn: () => fetchWorkspaceLogs(ws?.workspaceId, ws?.role),
  });

  const rows = data.filter((r) => {
    const kind = classifyLog(r);
    if (filter !== "all" && kind !== filter) return false;
    if (q && !`${r.description} ${r.actor_email ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  if (ws && ws.role !== "admin") {
    return (
      <AppShell title="Histórico">
        <p className="text-sm text-muted-foreground">Apenas administradores da organização podem acessar o Histórico.</p>
      </AppShell>
    );
  }

  return (
    <AppShell title="Histórico">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.k}
            onClick={() => setFilter(f.k)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm",
              filter === f.k ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
            )}
          >
            {f.l}
          </button>
        ))}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar..." className="ml-auto max-w-xs" />
      </div>
      <div className="panel divide-y divide-border overflow-hidden">
        {isLoading && <p className="p-4 text-sm text-muted-foreground">Carregando...</p>}
        {error && <p className="p-4 text-sm text-destructive">Não foi possível carregar o histórico.</p>}
        {!isLoading && !error && rows.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">Nenhum registro encontrado.</p>
        )}
        {rows.map((r) => {
          const kind = classifyLog(r);
          return (
            <div
              key={r.id}
              className={cn("flex flex-col gap-1 border-l-4 p-4 sm:flex-row sm:items-center sm:gap-4", KIND_BORDER[kind])}
            >
              <div className="w-32 shrink-0 text-xs text-muted-foreground">
                <p>{formatDate(r.created_at)}</p>
                <p>{formatTime(r.created_at)}</p>
              </div>
              <span
                className={cn(
                  "w-fit rounded px-2 py-0.5 text-[11px] font-medium",
                  KIND_BADGE[kind],
                )}
              >
                {LOG_KIND_LABEL[kind]}
              </span>
              <p className="min-w-0 flex-1 text-sm">{r.description}</p>
              <p className="truncate text-xs text-muted-foreground sm:w-56 sm:text-right">
                {r.actor_email ?? "Sistema"}
              </p>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}

export default HistoryPage;
