import { Fragment, useEffect, useMemo, useState, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Facebook, Info, Instagram, Linkedin, Loader2, Plus, RefreshCw, Search, Unplug } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ConnectionBadge } from "@/components/status-badge";
import { AccountAvatar } from "@/components/account-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAccounts, useClients, type AccountRow } from "@/hooks/use-posts";
import { formatDate, formatDateTime } from "@/lib/format";
import { clearPendingNonce, readPendingNonce } from "@/lib/meta-return";
import { createApprovalLink, metaAuth, metaConfirmConnect, metaDisconnect, metaPendingList, metaSync } from "@/lib/api";


const RESULT: Record<string, ["success" | "error", string]> = {
  connected: ["success", "Conta do Instagram conectada"],
  no_accounts: ["error", "Nenhuma conta profissional do Instagram vinculada a uma página foi encontrada."],
  not_configured: ["error", "A integração com a Meta ainda não foi configurada."],
  error: ["error", "Não foi possível concluir a conexão com a Meta."],
  cancelled: ["error", "Conexão cancelada no Instagram."],
  ig_error: ["error", "O Instagram recusou a autorização. Se o app estiver em desenvolvimento, a conta precisa ser testadora aceita."],
  state_invalid: ["error", "Retorno do Instagram inválido. Inicie a conexão novamente."],
  state_expired_or_used: ["error", "A tentativa de conexão expirou ou já foi usada. Inicie novamente."],
  forbidden: ["error", "Você não tem permissão para conectar contas neste cliente."],
  token_exchange: ["error", "O Instagram não confirmou a autorização (troca do código falhou)."],
  profile: ["error", "Não foi possível ler o perfil da conta autorizada."],
  save: ["error", "Autorizado, mas houve falha ao salvar a conexão. Tente novamente."],
  fb_cancelled: ["error", "Conexão cancelada no Facebook."],
  fb_error: ["error", "O Facebook recusou a autorização. Tente novamente."],
  fb_token_exchange: ["error", "O Facebook não confirmou a autorização (troca do código falhou)."],
  fb_pages: ["error", "Não foi possível listar as Páginas do Facebook autorizadas."],
};

type Provider = "instagram" | "facebook";

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  );
}

const PLATFORMS: { id: string; name: string; icon: (p: { className?: string }) => ReactElement; available: boolean }[] = [
  { id: "instagram", name: "Instagram", icon: (p) => <Instagram {...p} />, available: true },
  { id: "facebook", name: "Facebook", icon: (p) => <Facebook {...p} />, available: false },
  { id: "linkedin", name: "LinkedIn", icon: (p) => <Linkedin {...p} />, available: false },
  { id: "tiktok", name: "TikTok", icon: (p) => <TikTokIcon {...p} />, available: false },
];

function accountInsights(a: AccountRow) {
  const i = (a.insights ?? {}) as { reach?: number; total_interactions?: number; accounts_engaged?: number; profile_views?: number };
  const n = (v?: number | null) => (typeof v === "number" ? v.toLocaleString("pt-BR") : "—");
  return {
    has: a.followers_count != null || a.insights != null,
    followers: n(a.followers_count),
    reach: n(i.reach),
    interactions: n(i.total_interactions),
    engaged: n(i.accounts_engaged),
    profileViews: n(i.profile_views),
  };
}

function tokenStatus(a: AccountRow): { label: string; cls: string } {
  if (a.connection_status === "disconnected") return { label: "Sem token", cls: "text-muted-foreground" };
  if (a.connection_status === "expired") return { label: "Expirado", cls: "text-destructive" };
  if (a.token_expires_at) {
    const days = (new Date(a.token_expires_at).getTime() - Date.now()) / 86_400_000;
    if (days < 0) return { label: "Expirado", cls: "text-destructive" };
    if (days < 7) return { label: `Expira em ${Math.ceil(days)} dia(s)`, cls: "text-warning" };
  }
  return { label: "Ativo", cls: "text-success" };
}

function AccountsPage() {
  const { data: ws } = useWorkspace();
  const { data: accounts = [] } = useAccounts(ws?.workspaceId);
  const { data: clients = [] } = useClients(ws?.workspaceId);
  const queryClient = useQueryClient();
  const canShareLink = ws?.role === "admin" || ws?.role === "editor";
  async function shareApprovalLink(clientId: string) {
    if (!confirm("Gerar um novo link de aprovação? O link anterior deste cliente deixará de funcionar.")) return;
    try {
      const { url } = await createApprovalLink({ clientId });
      await navigator.clipboard.writeText(url).catch(() => undefined);
      toast.success("Link de aprovação copiado", { description: url, duration: 15000 });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const [search, setSearch] = useState("");
  const [clientFilter, setClientFilter] = useState("all");
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectStep, setConnectStep] = useState<"platform" | "form">("platform");
  const [clientId, setClientId] = useState("");
  const [newClient, setNewClient] = useState("");
  const [view, setView] = useState<AccountRow | null>(null);
  const [pendingNonce, setPendingNonce] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const pending = useQuery({
    queryKey: ["meta-pending", pendingNonce],
    enabled: !!pendingNonce,
    queryFn: () => metaPendingList({ nonce: pendingNonce! }),
  });
  // Pendência sumida/expirada: avisa e limpa.
  useEffect(() => {
    if (pendingNonce && pending.data && pending.data.accounts.length === 0) {
      clearPendingNonce();
      setPendingNonce(null);
      toast.error("A autorização expirou antes de ser concluída. Conecte novamente.");
    }
  }, [pendingNonce, pending.data]);
  // Conclui sozinho quando há uma única conta autorizada e permitida.
  useEffect(() => {
    const accs = pending.data?.accounts;
    if (accs?.length === 1 && accs[0]!.status !== "reject_other_workspace" && !confirmLink.isPending && picked.length === 1) {
      confirmLink.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending.data, picked]);
  useEffect(() => {
    if (pending.data) setPicked(pending.data.accounts.filter((a) => a.status !== "reject_other_workspace").map((a) => a.instagram_user_id));
  }, [pending.data]);
  const confirmLink = useMutation({
    mutationFn: () => metaConfirmConnect({ nonce: pendingNonce!, igUserIds: picked }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      clearPendingNonce();
      setPendingNonce(null);
      toast.success(`${r.linked} conta(s) vinculada(s)`);
      if (r.skipped.length) toast.error(`Recusadas (já em outra equipe): @${r.skipped.join(", @")}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const r = sp.get("meta");
    if (r === "select" && sp.get("n")) {
      setPendingNonce(sp.get("n"));
      window.history.replaceState({}, "", "/contas");
      return;
    }
    if (!r) {
      const n = readPendingNonce();
      if (n) setPendingNonce(n);
    }
    if (r && RESULT[r]) {
      const [kind, msg] = RESULT[r];
      toast[kind](msg);
      window.history.replaceState({}, "", "/contas");
    }
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, "");
    return accounts
      .filter(
        (a) =>
          (clientFilter === "all" || a.client_id === clientFilter) &&
          (!q || [a.username, a.name ?? "", a.clients?.name ?? ""].some((v) => v.toLowerCase().includes(q))),
      )
      .sort((x, y) => (x.clients?.name ?? "~").localeCompare(y.clients?.name ?? "~") || x.username.localeCompare(y.username));
  }, [accounts, search, clientFilter]);

  const startAuth = async (cid: string, provider: Provider) => {
    if (!ws) throw new Error("Workspace indisponível");
    const res = await metaAuth({ workspaceId: ws.workspaceId, clientId: cid, origin: window.location.origin, provider });
    if (res.redirectTo) {
      toast.info("A conexão com a Meta só continua no endereço oficial. Redirecionando…");
      const target = res.redirectTo;
      setTimeout(() => window.location.assign(target), 1500);
      return;
    }
    if (!res.url) {
      toast.error(res.error ?? "Integração com a Meta não configurada.");
      return;
    }
    window.location.href = res.url;
  };

  const connect = useMutation({
    mutationFn: async (provider: Provider) => {
      if (!ws) throw new Error("Workspace indisponível");
      let cid = clientId;
      if (cid === "new" || !cid) {
        const name = newClient.trim();
        if (!name) throw new Error("Informe o nome do cliente");
        const { data, error } = await supabase
          .from("clients")
          .insert({ workspace_id: ws.workspaceId, name })
          .select("id")
          .single();
        if (error) throw error;
        cid = data.id;
      }
      await startAuth(cid, provider);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reconnect = useMutation({
    mutationFn: async (a: AccountRow) => {
      if (!a.client_id) {
        setClientId("");
        setConnectOpen(true);
        return;
      }
      await startAuth(a.client_id, a.auth_provider === "facebook" ? "facebook" : "instagram");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const refresh = useMutation({
    mutationFn: (id: string) => metaSync({ accountId: id }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      (r.ok ? toast.success : toast.error)(r.message);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const disconnect = useMutation({
    mutationFn: (id: string) => metaDisconnect({ accountId: id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      toast.success("Conta desconectada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openConnect = () => {
    setClientId(clients[0]?.id ?? "new");
    setNewClient("");
    setConnectStep("platform");
    setConnectOpen(true);
  };

  return (
    <AppShell
      title="Contas do Instagram"
      actions={
        canShareLink ? <Button size="sm" onClick={openConnect}>
          <Plus className="mr-1.5 h-4 w-4" /> Conectar nova conta
        </Button> : undefined
      }
    >
      <div className="mb-5 flex items-start gap-3 rounded-lg border border-primary/25 bg-primary/10 p-4 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div>
          <p className="font-medium">Integração oficial com a Meta</p>
          <p className="text-muted-foreground">
            Cada nova conexão adiciona uma conta à lista, sem substituir as anteriores. Nenhuma senha do Instagram é
            pedida ou guardada: a autorização acontece na própria Meta.
          </p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">
          Equipe {ws?.workspaceName ?? ""} · Contas conectadas <span className="text-muted-foreground">({accounts.length})</span>
        </h2>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar conta ou cliente..."
              className="w-64 pl-8"
            />
          </div>
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">Todos os clientes</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((a, i) => {
          const tk = tokenStatus(a);
          const newGroup = i === 0 || filtered[i - 1]!.client_id !== a.client_id;
          return (
            <Fragment key={a.id}>
            {newGroup && (
              <div className="flex items-center gap-2 pt-2 sm:col-span-2 xl:col-span-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {a.clients?.name ?? "Sem cliente"}
                </h3>
                {a.client_id && canShareLink && (
                  <Button size="sm" variant="ghost" className="ml-auto h-7 text-xs" onClick={() => shareApprovalLink(a.client_id!)}>
                    Gerar link de aprovação
                  </Button>
                )}
              </div>
            )}
            <div className="panel flex flex-col gap-3 p-4">
              <div className="flex items-center gap-3">
                <AccountAvatar a={a} size={11} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">@{a.username}</p>
                  <p className="truncate text-xs text-muted-foreground">{a.name ?? "—"}</p>
                </div>
                <div className="ml-auto">
                  <ConnectionBadge status={a.connection_status} />
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-muted-foreground">Cliente</dt>
                <dd className="truncate text-right font-medium">{a.clients?.name ?? "—"}</dd>
                <dt className="text-muted-foreground">Token</dt>
                <dd className={`text-right font-medium ${tk.cls}`}>{tk.label}</dd>
                <dt className="text-muted-foreground">Conectada em</dt>
                <dd className="text-right">{formatDate(a.connected_at)}</dd>
                <dt className="text-muted-foreground">Última sincronização</dt>
                <dd className="text-right">{a.last_sync_at ? formatDateTime(a.last_sync_at) : "—"}</dd>
                {accountInsights(a).has && (
                  <>
                    <dt className="text-muted-foreground">Seguidores</dt>
                    <dd className="text-right font-medium">{accountInsights(a).followers}</dd>
                    <dt className="text-muted-foreground">Alcance (28 dias)</dt>
                    <dd className="text-right font-medium">{accountInsights(a).reach}</dd>
                    <dt className="text-muted-foreground">Interações (28 dias)</dt>
                    <dd className="text-right font-medium">{accountInsights(a).interactions}</dd>
                  </>
                )}
              </dl>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={() => setView(a)}>
                  <Eye className="mr-1.5 h-3.5 w-3.5" /> Visualizar
                </Button>
                {canShareLink && <>
                <Button variant="outline" size="sm" disabled={reconnect.isPending} onClick={() => reconnect.mutate(a)}>
                  <Instagram className="mr-1.5 h-3.5 w-3.5" /> Reconectar
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={refresh.isPending || a.connection_status === "disconnected"}
                  onClick={() => refresh.mutate(a.id)}
                >
                  {refresh.isPending && refresh.variables === a.id ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Atualizar
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disconnect.isPending || a.connection_status === "disconnected"}
                  onClick={() => {
                    if (confirm(`Desconectar @${a.username}?`)) disconnect.mutate(a.id);
                  }}
                >
                  <Unplug className="mr-1.5 h-3.5 w-3.5" /> Desconectar
                </Button>
                </>}
              </div>
            </div>
            </Fragment>
          );
        })}
        {!filtered.length && (
          <p className="panel p-10 text-center text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">
            {accounts.length ? "Nenhuma conta encontrada neste filtro." : 'Nenhuma conta conectada ainda. Clique em "Conectar nova conta".'}
          </p>
        )}
      </div>

      <Dialog
        open={connectOpen}
        onOpenChange={(o) => {
          setConnectOpen(o);
          if (!o) setConnectStep("platform");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {connectStep === "platform" ? "Conectar nova conta" : "Conectar nova conta do Instagram"}
            </DialogTitle>
          </DialogHeader>
          {connectStep === "platform" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                {PLATFORMS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!p.available}
                    onClick={() => setConnectStep("form")}
                    className={`relative flex aspect-square flex-col items-center justify-center gap-3 overflow-hidden rounded-lg border border-border transition-colors ${
                      p.available
                        ? "cursor-pointer hover:border-primary/50 hover:bg-primary/5"
                        : "cursor-not-allowed opacity-60"
                    }`}
                  >
                    {!p.available && (
                      <span className="absolute -right-9 top-4 rotate-45 bg-primary px-10 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                        em breve
                      </span>
                    )}
                    <p.icon className="h-10 w-10" />
                    <span className="text-sm font-medium">{p.name}</span>
                  </button>
                ))}
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setConnectOpen(false)}>
                  Cancelar
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Equipe</Label>
              <p className="rounded-md border border-input px-3 py-2 text-sm">{ws?.workspaceName ?? "—"}</p>
            </div>
            <div className="space-y-2">
              <Label>Cliente</Label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value="new">+ Novo cliente</option>
              </select>
            </div>
            {clientId === "new" && (
              <div className="space-y-2">
                <Label>Nome do novo cliente</Label>
                <Input value={newClient} onChange={(e) => setNewClient(e.target.value)} placeholder="Ex.: Empresa XYZ" />
              </div>
            )}
            <div className="space-y-2">
              <Label>Como autorizar</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="outline"
                  className="h-auto flex-col items-start gap-1 whitespace-normal p-3 text-left"
                  disabled={connect.isPending}
                  onClick={() => connect.mutate("instagram")}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {connect.isPending && connect.variables === "instagram" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Instagram className="h-4 w-4" />
                    )}
                    Entrar com Instagram
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Login direto na conta profissional do Instagram.
                  </span>
                </Button>
                <Button
                  variant="outline"
                  className="h-auto flex-col items-start gap-1 whitespace-normal p-3 text-left"
                  disabled={connect.isPending}
                  onClick={() => connect.mutate("facebook")}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {connect.isPending && connect.variables === "facebook" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Facebook className="h-4 w-4" />
                    )}
                    Entrar com Facebook
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Para contas gerenciadas por uma Página no Meta Business Suite.
                  </span>
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              A autorização acontece diretamente na Meta. Nenhuma senha do Instagram ou do Facebook é solicitada ou
              armazenada pela plataforma.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConnectStep("platform")}>
              Voltar
            </Button>
            <Button variant="ghost" onClick={() => setConnectOpen(false)}>
              Cancelar
            </Button>
          </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!pendingNonce} onOpenChange={(o) => !o && setPendingNonce(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Escolha as contas para vincular{pending.data?.clientName ? ` a ${pending.data.clientName}` : ""}</DialogTitle>
          </DialogHeader>
          {pending.isLoading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin" />
          ) : !pending.data?.accounts.length ? (
            <p className="text-sm text-muted-foreground">A autorização expirou ou não encontrou contas. Conecte novamente.</p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {pending.data.accounts.map((a) => {
                const blocked = a.status === "reject_other_workspace";
                const on = picked.includes(a.instagram_user_id);
                return (
                  <label key={a.instagram_user_id} className={`flex items-start gap-3 rounded-md border border-border p-3 ${blocked ? "opacity-60" : "cursor-pointer"}`}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      disabled={blocked}
                      checked={on && !blocked}
                      onChange={() => setPicked((p) => (on ? p.filter((x) => x !== a.instagram_user_id) : [...p, a.instagram_user_id]))}
                    />
                    {a.profile_picture ? <img src={a.profile_picture} alt="" className="h-8 w-8 rounded-full" /> : <Instagram className="h-8 w-8" />}
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">@{a.username}</p>
                      <p className="text-xs text-muted-foreground">Página: {a.facebook_page_name ?? "—"}</p>
                      {a.note && <p className={`text-xs ${blocked ? "text-destructive" : "text-warning"}`}>{a.note}</p>}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPendingNonce(null)}>Cancelar</Button>
            <Button disabled={!picked.length || confirmLink.isPending} onClick={() => confirmLink.mutate()}>
              {confirmLink.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Vincular {picked.length} conta(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent>
          {view && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-3">
                  <AccountAvatar a={view} /> @{view.username}
                </DialogTitle>
              </DialogHeader>
              <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-sm">
                <dt className="text-muted-foreground">Nome</dt>
                <dd>{view.name ?? "—"}</dd>
                <dt className="text-muted-foreground">Cliente</dt>
                <dd>{view.clients?.name ?? "—"}</dd>
                <dt className="text-muted-foreground">Status</dt>
                <dd>
                  <ConnectionBadge status={view.connection_status} />
                </dd>
                <dt className="text-muted-foreground">Token</dt>
                <dd>
                  {tokenStatus(view).label}
                  {view.token_expires_at && ` · até ${formatDate(view.token_expires_at)}`}
                </dd>
                <dt className="text-muted-foreground">Conectada por</dt>
                <dd>{view.auth_provider === "facebook" ? "Login do Facebook" : "Login do Instagram"}</dd>
                <dt className="text-muted-foreground">Página do Facebook</dt>
                <dd>{view.facebook_page_name ?? "—"}</dd>
                <dt className="text-muted-foreground">Conectada em</dt>
                <dd>{formatDateTime(view.connected_at)}</dd>
                <dt className="text-muted-foreground">Última sincronização</dt>
                <dd>{view.last_sync_at ? formatDateTime(view.last_sync_at) : "—"}</dd>
                {accountInsights(view).has && (
                  <>
                    <dt className="text-muted-foreground">Seguidores</dt>
                    <dd>{accountInsights(view).followers}</dd>
                    <dt className="text-muted-foreground">Métricas (28 dias)</dt>
                    <dd>
                      Alcance {accountInsights(view).reach} · Contas engajadas {accountInsights(view).engaged} ·
                      Interações {accountInsights(view).interactions} · Visitas ao perfil {accountInsights(view).profileViews}
                      {view.insights_updated_at && ` (atualizado em ${formatDateTime(view.insights_updated_at)})`}
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">Permissões</dt>
                <dd className="flex flex-wrap gap-1">
                  {view.permissions.length
                    ? view.permissions.map((p) => (
                        <span key={p} className="rounded border border-border px-1.5 py-0.5 text-xs">
                          {p}
                        </span>
                      ))
                    : "—"}
                </dd>
              </dl>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

export default AccountsPage;
