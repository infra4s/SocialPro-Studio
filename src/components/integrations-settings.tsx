import { useEffect, useState, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  Copy,
  Eye,
  EyeOff,
  Facebook,
  Instagram,
  KeyRound,
  Loader2,
  MessageCircle,
  RefreshCw,
  Unplug,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useWorkspace } from "@/hooks/use-workspace";
import { formatDateTime } from "@/lib/format";
import { googleAuth, googleCalendarDisconnect, googleCalendarStatus, googleCalendarSync } from "@/lib/api";
import { cn } from "@/lib/utils";

const SUPABASE_URL = ((import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ?? "").replace(/\/$/, "");
const webhookUrl = (source: string) => `${SUPABASE_URL}/functions/v1/meta-webhook/${source}`;

function MetaIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 15.5c0-4.5 2.2-8.5 4.8-8.5 3.6 0 5.7 10 9.2 10 1.9 0 3-1.7 3-4 0-3.4-1.9-6-4.2-6-3 0-5.4 5.2-7.4 8.3C7.3 17.3 6.1 18 5 18c-1.3 0-2-1.1-2-2.5Z" />
    </svg>
  );
}

/** Oculta o meio do ID do projeto na URL, mantendo as extremidades visíveis. */
function maskUrl(url: string): string {
  return url.replace(/^(https?:\/\/)([^./]+)/, (_, scheme: string, ref: string) =>
    ref.length > 8 ? `${scheme}${ref.slice(0, 4)}${"•".repeat(ref.length - 8)}${ref.slice(-4)}` : `${scheme}${ref}`,
  );
}

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="flex gap-2">
      <Input
        readOnly
        value={revealed ? value : maskUrl(value)}
        className="font-mono text-xs"
        onFocus={(e) => revealed && e.currentTarget.select()}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        aria-label={revealed ? "Ocultar URL" : "Mostrar URL"}
        title={revealed ? "Ocultar URL" : "Mostrar URL"}
        onClick={() => setRevealed((r) => !r)}
      >
        {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        aria-label="Copiar URL completa"
        title="Copiar URL completa"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            toast.error("Não foi possível copiar. Selecione e copie manualmente.");
          }
        }}
      >
        {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  );
}

const WEBHOOKS: { id: string; name: string; hint: string; icon: (p: { className?: string }) => ReactElement }[] = [
  {
    id: "instagram",
    name: "Instagram",
    hint: "Comentários, menções e mensagens das contas profissionais (produto Instagram no painel da Meta).",
    icon: (p) => <Instagram {...p} />,
  },
  {
    id: "facebook",
    name: "Facebook",
    hint: "Eventos das Páginas do Facebook (produto Webhooks › objeto Page).",
    icon: (p) => <Facebook {...p} />,
  },
  {
    id: "messenger",
    name: "Facebook Messenger",
    hint: "Mensagens recebidas pelas Páginas (produto Messenger › Webhooks).",
    icon: (p) => <MessageCircle {...p} />,
  },
];

function MetaSettings() {
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <MetaIcon className="h-5 w-5" />
        </span>
        <div>
          <p className="font-semibold">Meta</p>
          <p className="text-sm text-muted-foreground">Instagram, Facebook e Facebook Messenger.</p>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">URLs de webhook</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Cole cada URL em “URL de retorno de chamada” no painel do app da Meta. Em “Verificar token”, use o mesmo valor
          cadastrado no servidor como <code className="rounded bg-secondary px-1 text-xs">META_WEBHOOK_VERIFY_TOKEN</code>.
        </p>
        <div className="space-y-3">
          {WEBHOOKS.map((w) => (
            <div key={w.id} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <w.icon className="h-4 w-4" />
                <p className="text-sm font-medium">{w.name}</p>
              </div>
              <p className="text-xs text-muted-foreground">{w.hint}</p>
              <CopyField value={webhookUrl(w.id)} />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Cada evento recebido tem a assinatura conferida com o segredo do app. Por enquanto os eventos são apenas
          validados e registrados no log do servidor.
        </p>
      </section>

      <section className="space-y-2 border-t border-border pt-5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Credenciais no servidor</h3>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET: login do Instagram</li>
          <li>META_APP_ID e META_APP_SECRET: login do Facebook, Facebook e Messenger</li>
          <li>META_REDIRECT_URI: retorno da autorização do Instagram</li>
          <li>META_WEBHOOK_VERIFY_TOKEN: token de verificação dos webhooks</li>
        </ul>
        <p className="text-xs text-muted-foreground">
          Os segredos e tokens ficam apenas no backend e nunca são expostos no navegador.
        </p>
      </section>
    </div>
  );
}

const GOOGLE_RESULT: Record<string, ["success" | "error", string]> = {
  connected: ["success", "Google Agenda conectado. Os posts agendados já estão sendo enviados."],
  cancelled: ["error", "Conexão com o Google cancelada."],
  not_configured: ["error", "Google Agenda não configurado no servidor (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET)."],
  scope_missing: ["error", "A permissão de agenda não foi concedida. Conecte de novo e marque o acesso à agenda."],
  state_invalid: ["error", "Retorno do Google inválido. Inicie a conexão novamente."],
  state_expired_or_used: ["error", "A tentativa de conexão expirou ou já foi usada. Inicie novamente."],
  forbidden: ["error", "Apenas administradores podem conectar o Google Agenda."],
  token_exchange: ["error", "O Google não confirmou a autorização (troca do código falhou)."],
  calendar_create: ["error", "Autorizado, mas não foi possível criar a agenda no Google."],
  save: ["error", "Autorizado, mas houve falha ao salvar a conexão. Tente novamente."],
  error: ["error", "Não foi possível concluir a conexão com o Google."],
};

function GoogleSettings() {
  const { data: ws } = useWorkspace();
  const workspaceId = ws?.workspaceId;
  const queryClient = useQueryClient();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const status = useQuery({
    queryKey: ["google-calendar", workspaceId],
    enabled: !!workspaceId,
    queryFn: () => googleCalendarStatus({ workspaceId: workspaceId! }),
  });
  const conn = status.data?.connection ?? null;

  const connect = useMutation({
    mutationFn: async () => {
      const r = await googleAuth({ workspaceId: workspaceId!, origin: window.location.origin });
      if (r.redirectTo) {
        toast.info("A conexão com o Google só continua no endereço oficial. Redirecionando…");
        const target = r.redirectTo;
        setTimeout(() => window.location.assign(target), 1500);
        return;
      }
      if (!r.url) throw new Error(r.error ?? "Google Agenda não configurado.");
      window.location.href = r.url;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const sync = useMutation({
    mutationFn: () => googleCalendarSync({ workspaceId: workspaceId! }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["google-calendar", workspaceId] });
      if (!r.ok) {
        toast.error(r.error ?? "Falha ao sincronizar.");
        return;
      }
      const changes = (r.created ?? 0) + (r.updated ?? 0) + (r.deleted ?? 0);
      toast.success(changes ? `Agenda atualizada: ${changes} alteração(ões).` : "Agenda já estava em dia.");
      if (r.failed) toast.error(`${r.failed} evento(s) não puderam ser sincronizados.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const disconnect = useMutation({
    mutationFn: () => googleCalendarDisconnect({ workspaceId: workspaceId! }),
    onSuccess: () => {
      setConfirmDisconnect(false);
      queryClient.invalidateQueries({ queryKey: ["google-calendar", workspaceId] });
      toast.success("Google Agenda desconectado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <CalendarDays className="h-5 w-5" />
        </span>
        <div>
          <p className="font-semibold">Google Agenda</p>
          <p className="text-sm text-muted-foreground">
            Os posts agendados aparecem numa agenda própria no Google e são atualizados a cada 2 minutos quando mudam de
            horário, são publicados ou cancelados.
          </p>
        </div>
      </div>

      <section className="space-y-3 rounded-lg border border-border p-4">
        {status.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </p>
        ) : conn ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{conn.google_email ?? "Conta Google"}</p>
                <p className="truncate text-xs text-muted-foreground">Agenda: {conn.calendar_name ?? "—"}</p>
              </div>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium",
                  conn.status === "connected"
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-destructive/30 bg-destructive/10 text-destructive",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", conn.status === "connected" ? "bg-success" : "bg-destructive")} />
                {conn.status === "connected" ? "Conectado" : "Erro"}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Conectado em</dt>
              <dd className="text-right">{formatDateTime(conn.connected_at)}</dd>
              <dt className="text-muted-foreground">Última sincronização</dt>
              <dd className="text-right">{conn.last_sync_at ? formatDateTime(conn.last_sync_at) : "—"}</dd>
              <dt className="text-muted-foreground">Eventos na agenda</dt>
              <dd className="text-right">{conn.events}</dd>
            </dl>
            {conn.last_error && <p className="text-xs text-destructive">{conn.last_error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={sync.isPending} onClick={() => sync.mutate()}>
                {sync.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                Sincronizar agora
              </Button>
              {conn.status === "error" && (
                <Button size="sm" disabled={connect.isPending} onClick={() => connect.mutate()}>
                  Reconectar
                </Button>
              )}
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDisconnect(true)}>
                <Unplug className="mr-1.5 h-3.5 w-3.5" /> Desconectar
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {status.data?.configured === false
                ? "Falta cadastrar as credenciais do Google no servidor (veja abaixo)."
                : "Nenhuma conta Google conectada."}
            </p>
            <Button disabled={connect.isPending || status.data?.configured === false} onClick={() => connect.mutate()}>
              {connect.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarDays className="mr-1.5 h-4 w-4" />}
              Conectar Google Agenda
            </Button>
          </div>
        )}
      </section>

      <section className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Configuração no Google Cloud</h3>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>No Google Cloud Console, crie um projeto e ative a Google Calendar API.</li>
          <li>
            Em “Tela de consentimento OAuth”, adicione os escopos <code className="rounded bg-secondary px-1 text-xs">openid</code>,{" "}
            <code className="rounded bg-secondary px-1 text-xs">email</code> e{" "}
            <code className="rounded bg-secondary px-1 text-xs">calendar.app.created</code>.
          </li>
          <li>Em “Credenciais”, crie um ID do cliente OAuth do tipo “Aplicativo da Web” com este URI de redirecionamento:</li>
        </ol>
        <CopyField value={status.data?.redirectUri ?? `${SUPABASE_URL}/functions/v1/google-oauth-callback`} />
        <p className="text-sm text-muted-foreground">
          Depois cadastre no servidor os segredos <code className="rounded bg-secondary px-1 text-xs">GOOGLE_CLIENT_ID</code> e{" "}
          <code className="rounded bg-secondary px-1 text-xs">GOOGLE_CLIENT_SECRET</code>.
        </p>
        <p className="text-xs text-muted-foreground">
          O sistema só acessa a agenda que ele mesmo cria; as outras agendas da conta ficam fora do alcance. Enquanto o app
          estiver em modo de teste no Google, só as contas adicionadas como testadoras conseguem conectar.
        </p>
      </section>

      <AlertDialog open={confirmDisconnect} onOpenChange={(o) => !disconnect.isPending && setConfirmDisconnect(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desconectar o Google Agenda?</AlertDialogTitle>
            <AlertDialogDescription>
              A autorização será revogada no Google e os novos agendamentos deixarão de aparecer lá. A agenda “
              {conn?.calendar_name ?? "4Scale Social"}” continua na conta Google com os eventos já criados; se quiser, apague-a
              pelo próprio Google Agenda.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnect.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={disconnect.isPending}
              onClick={(e) => {
                e.preventDefault();
                disconnect.mutate();
              }}
            >
              {disconnect.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Desconectar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const PROVIDERS = [
  { id: "meta", name: "Meta", icon: MetaIcon },
  { id: "google", name: "Google Agenda", icon: CalendarDays },
] as const;

export function IntegrationsSettings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [active, setActive] = useState<(typeof PROVIDERS)[number]["id"]>(searchParams.get("google") ? "google" : "meta");
  // Retorno do OAuth do Google: avisa o resultado e limpa o parâmetro.
  useEffect(() => {
    const r = searchParams.get("google");
    if (!r) return;
    const [kind, msg] = GOOGLE_RESULT[r] ?? GOOGLE_RESULT["error"]!;
    toast[kind](msg);
    setSearchParams({ tab: "integrations" }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="grid gap-4 md:grid-cols-[200px_1fr]">
      <nav className="panel flex flex-row gap-1 p-2 md:flex-col" aria-label="Integrações">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setActive(p.id)}
            aria-current={active === p.id ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors",
              active === p.id ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary/60",
            )}
          >
            <p.icon className={cn("h-4 w-4", active === p.id && "text-primary")} />
            {p.name}
          </button>
        ))}
      </nav>
      <div className="panel min-w-0 p-5">
        {active === "meta" && <MetaSettings />}
        {active === "google" && <GoogleSettings />}
      </div>
    </div>
  );
}
