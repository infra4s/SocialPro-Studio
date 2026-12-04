import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDownRight,
  ArrowUpRight,
  Eye,
  Heart,
  Loader2,
  Minus,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ConnectionBadge } from "@/components/status-badge";
import { AccountAvatar, providerLabel } from "@/components/account-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAccounts, type AccountRow } from "@/hooks/use-posts";
import { metaInsights, metaSync } from "@/lib/api";
import { cn } from "@/lib/utils";

const MAX_DAYS = 30;
type Preset = "7" | "14" | "28" | "30" | "custom";
const PRESETS: { id: Preset; label: string }[] = [
  { id: "7", label: "Últimos 7 dias" },
  { id: "14", label: "Últimos 14 dias" },
  { id: "28", label: "Últimos 28 dias" },
  { id: "30", label: "Últimos 30 dias" },
  { id: "custom", label: "Personalizado" },
];

/** Data local no formato YYYY-MM-DD. */
const iso = (d: Date) => d.toLocaleDateString("en-CA");
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
const diffDays = (a: string, b: string) =>
  Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000) + 1;
const shortDate = (s: string) =>
  new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const fmt = (v?: number | null) => (typeof v === "number" ? v.toLocaleString("pt-BR") : "—");

function presetRange(p: Exclude<Preset, "custom">) {
  // Até ontem: o dia corrente ainda está incompleto na Meta.
  const end = addDays(new Date(), -1);
  return { start: iso(addDays(end, -(Number(p) - 1))), end: iso(end) };
}

function Delta({
  cur,
  prev,
  unit,
  absolute,
  empty = "Sem dados para comparar",
}: {
  cur: number | null | undefined;
  prev: number | null | undefined;
  unit?: string;
  /** Mostra a diferença em números além do percentual (ex.: total de seguidores). */
  absolute?: boolean;
  empty?: string;
}) {
  if (typeof cur !== "number" || typeof prev !== "number") {
    return <p className="text-[11px] text-muted-foreground">{empty}</p>;
  }
  const diff = cur - prev;
  const pct = prev > 0 ? (diff / prev) * 100 : null;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  const tone = diff > 0 ? "text-emerald-500" : diff < 0 ? "text-red-500" : "text-muted-foreground";
  const label =
    diff === 0
      ? "Igual ao período anterior"
      : (() => {
          const sign = diff > 0 ? "+" : "";
          const pctText =
            pct !== null
              ? `${sign}${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
              : null;
          const abs = `${sign}${fmt(diff)}`;
          const main = absolute ? (pctText ? `${abs} (${pctText})` : abs) : (pctText ?? abs);
          return `${main} ${diff > 0 ? "acima" : "abaixo"}`;
        })();
  return (
    <div className="space-y-0.5">
      <p className={cn("flex items-center gap-1 text-[11px] font-medium", tone)}>
        <Icon className="h-3.5 w-3.5 shrink-0" /> {label}
      </p>
      <p className="text-[11px] text-muted-foreground">
        Anterior: {fmt(prev)}
        {unit ? ` ${unit}` : ""}
      </p>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  sub,
  loading,
  children,
}: {
  icon: typeof Users;
  label: string;
  value?: number | null | undefined;
  sub?: string | undefined;
  loading: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-background/40 p-3">
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </span>
      {loading ? (
        <div className="space-y-1.5">
          <div className="h-6 w-16 animate-pulse rounded bg-muted" />
          <div className="h-3 w-20 animate-pulse rounded bg-muted" />
        </div>
      ) : (
        <>
          <span className="text-xl font-semibold tabular-nums">{fmt(value)}</span>
          {sub && <span className="-mt-1 text-[11px] text-muted-foreground">{sub}</span>}
          <div className="mt-auto border-t border-border pt-1.5">{children}</div>
        </>
      )}
    </div>
  );
}

function AccountCard({
  a,
  start,
  end,
  canRefresh,
  refreshing,
  onRefresh,
}: {
  a: AccountRow;
  start: string;
  end: string;
  canRefresh: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const disconnected = a.connection_status === "disconnected";
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["insights", a.id, start, end],
    enabled: !disconnected,
    staleTime: 10 * 60_000,
    retry: 1,
    queryFn: () => metaInsights({ accountId: a.id, start, end }),
  });
  const loading = isLoading && !disconnected;
  const f = data?.followers;
  const followers = f?.atEnd ?? f?.total ?? a.followers_count;
  const gained = f?.gained;
  // Com histórico diário nos dois períodos, compara o total; senão, os novos seguidores informados pela Meta.
  const hasHistory = typeof f?.atEnd === "number" && typeof f?.atPrevEnd === "number";

  return (
    <div className="panel flex flex-col gap-4 p-4">
      <div className="flex items-center gap-3">
        <AccountAvatar a={a} size={11} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">@{a.username}</p>
          <p className="truncate text-xs text-muted-foreground">
            {a.clients?.name ?? "Sem cliente"} · {providerLabel(a.auth_provider)}
          </p>
        </div>
        <div className="ml-auto">
          <ConnectionBadge status={a.connection_status} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Metric
          icon={Users}
          label="Seguidores"
          value={followers}
          sub={typeof gained === "number" ? `+${fmt(gained)} novos no período` : undefined}
          loading={loading}
        >
          {hasHistory ? (
            <Delta cur={f!.atEnd} prev={f!.atPrevEnd} absolute />
          ) : (
            <Delta
              cur={gained}
              prev={f?.prevGained}
              unit="novos"
              empty="Histórico de seguidores em formação"
            />
          )}
        </Metric>
        <Metric icon={Eye} label="Alcance" value={data?.reach.value} loading={loading}>
          <Delta cur={data?.reach.value} prev={data?.reach.prev} />
        </Metric>
        <Metric icon={Heart} label="Interações" value={data?.interactions.value} loading={loading}>
          <Delta cur={data?.interactions.value} prev={data?.interactions.prev} />
        </Metric>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {disconnected
            ? "Conta sem autorização. Use Reconectar em Contas."
            : error
              ? (error as Error).message
              : data
                ? `${shortDate(data.range.since)} a ${shortDate(new Date(new Date(data.range.until).getTime() - 1).toISOString())} · comparado a ${shortDate(data.range.prevSince)} a ${shortDate(new Date(new Date(data.range.prevUntil).getTime() - 1).toISOString())}`
                : ""}
        </span>
        {canRefresh && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 shrink-0"
            disabled={refreshing || isFetching || disconnected}
            onClick={onRefresh}
          >
            {refreshing || isFetching ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            )}
            Atualizar
          </Button>
        )}
      </div>
    </div>
  );
}

function AnalyticsPage() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const { data: accounts = [], isLoading } = useAccounts(ws?.workspaceId);
  const [search, setSearch] = useState("");
  const [preset, setPreset] = useState<Preset>("28");
  const [custom, setCustom] = useState(() => presetRange("28"));
  const canRefresh = ws?.role === "admin" || ws?.role === "editor";

  const today = iso(new Date());
  const range = preset === "custom" ? custom : presetRange(preset);
  const customDays = diffDays(custom.start, custom.end);
  const customError =
    preset !== "custom"
      ? null
      : customDays < 1
        ? "A data inicial deve ser anterior à final."
        : customDays > MAX_DAYS
          ? `Escolha um período de até ${MAX_DAYS} dias.`
          : null;

  const refresh = useMutation({
    mutationFn: (id: string) => metaSync({ accountId: id }),
    onSuccess: (r, id) => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["insights", id] });
      (r.ok ? toast.success : toast.error)(r.message);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const list = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, "");
    return accounts
      .filter(
        (a) =>
          !q ||
          [a.username, a.name ?? "", a.clients?.name ?? ""].some((v) =>
            v.toLowerCase().includes(q),
          ),
      )
      .sort(
        (x, y) =>
          (x.clients?.name ?? "~").localeCompare(y.clients?.name ?? "~") ||
          x.username.localeCompare(y.username) ||
          (x.auth_provider ?? "").localeCompare(y.auth_provider ?? ""),
      );
  }, [accounts, search]);

  return (
    <AppShell title="Analytics">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar conta ou cliente"
            className="pl-9"
          />
        </div>
        <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
          <SelectTrigger className="w-48" aria-label="Período">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRESETS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {preset === "custom" && (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              aria-label="Data inicial"
              className="w-40"
              value={custom.start}
              max={custom.end}
              onChange={(e) =>
                e.target.value && setCustom((c) => ({ ...c, start: e.target.value }))
              }
            />
            <span className="text-xs text-muted-foreground">até</span>
            <Input
              type="date"
              aria-label="Data final"
              className="w-40"
              value={custom.end}
              min={custom.start}
              max={today}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, end: e.target.value }))}
            />
          </div>
        )}
      </div>
      <p
        className={cn(
          "-mt-2 mb-4 text-xs",
          customError ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {customError ??
          "Cada indicador é comparado ao período anterior de mesma duração. O total de seguidores é registrado todo dia desde 04/12/2026; antes disso, a comparação usa os novos seguidores informados pela Meta (últimos 30 dias, contas com 100+ seguidores)."}
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        {!customError &&
          list.map((a) => (
            <AccountCard
              key={a.id}
              a={a}
              start={range.start}
              end={range.end}
              canRefresh={canRefresh}
              refreshing={refresh.isPending && refresh.variables === a.id}
              onRefresh={() => refresh.mutate(a.id)}
            />
          ))}
        {!list.length && (
          <p className="panel col-span-full p-10 text-center text-sm text-muted-foreground">
            {isLoading
              ? "Carregando..."
              : search
                ? "Nenhuma conta encontrada."
                : "Nenhuma conta do Instagram conectada."}
          </p>
        )}
      </div>
    </AppShell>
  );
}

export default AnalyticsPage;
