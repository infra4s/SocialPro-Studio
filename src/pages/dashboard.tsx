import { Link } from "react-router-dom";
import { useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Instagram, Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PostComposer } from "@/components/post-composer";
import { MediaThumb } from "@/components/media-thumb";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAccounts, usePosts } from "@/hooks/use-posts";
import { POST_TYPE_LABEL, formatDate, formatTime } from "@/lib/format";


function StatCard({ label, value, icon: Icon }: { label: string; value: number; icon: React.ElementType }) {
  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
    </div>
  );
}

function MiniCalendar({ posts }: { posts: Array<{ scheduled_at: string | null }> }) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const offset = first.getDay();
  const counts = new Map<number, number>();
  posts.forEach((p) => {
    if (!p.scheduled_at) return;
    const d = new Date(p.scheduled_at);
    if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear())
      counts.set(d.getDate(), (counts.get(d.getDate()) ?? 0) + 1);
  });

  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-medium">
          {now.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
        </p>
        <Link to="/calendario" className="text-xs text-primary hover:underline">
          Ver calendário
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
        {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
        {Array.from({ length: offset }).map((_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: days }).map((_, i) => {
          const day = i + 1;
          const count = counts.get(day) ?? 0;
          const today = day === now.getDate();
          return (
            <div
              key={day}
              className={`rounded-md py-1.5 text-xs ${today ? "bg-primary/20 text-foreground" : count ? "bg-secondary text-foreground" : "text-muted-foreground"}`}
            >
              {day}
              {count > 0 && <span className="mt-0.5 block h-1 w-1 mx-auto rounded-full bg-primary" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Dashboard() {
  const { data: ws } = useWorkspace();
  const { data: posts = [] } = usePosts(ws?.workspaceId);
  const { data: accounts = [] } = useAccounts(ws?.workspaceId);
  const [open, setOpen] = useState(false);

  const scheduled = posts.filter((p) => p.status === "scheduled");
  const published = posts.filter((p) => p.status === "published");
  const failed = posts.filter((p) => p.status === "failed");
  const upcoming = scheduled.slice(0, 6);

  return (
    <AppShell
      title="Dashboard"
      actions={
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Nova publicação
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Contas conectadas" value={accounts.filter((a) => a.connection_status === "connected").length} icon={Instagram} />
        <StatCard label="Posts agendados" value={scheduled.length} icon={CalendarClock} />
        <StatCard label="Posts publicados" value={published.length} icon={CheckCircle2} />
        <StatCard label="Publicações com erro" value={failed.length} icon={AlertTriangle} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="panel">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold">Próximas publicações</h2>
          </div>
          {upcoming.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              Nenhuma publicação agendada ainda.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {upcoming.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <MediaThumb path={p.media[0]?.media_url} mediaType={p.media[0]?.media_type} className="h-12 w-12" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">@{p.instagram_accounts?.username ?? "—"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {POST_TYPE_LABEL[p.post_type]} · {formatDate(p.scheduled_at)} · {formatTime(p.scheduled_at)}
                    </p>
                  </div>
                  <StatusBadge status={p.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <MiniCalendar posts={posts.filter((p) => p.status === "scheduled" || p.status === "published")} />
      </div>

      <PostComposer open={open} onOpenChange={setOpen} />
    </AppShell>
  );
}

export default Dashboard;
