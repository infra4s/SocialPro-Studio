import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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
import { useAccounts, usePosts } from "@/hooks/use-posts";
import { POST_TYPE_LABEL } from "@/lib/format";
import { CONFLICT_WINDOW_MINUTES } from "@/lib/conflicts";

const TEMPLATE = `conta;formato;data;horario;legenda;hashtags;midias;facebook
@minhaconta;post;25/09/2026;09:30;Bom dia!;#agencia #social;foto1.jpg;sim
@minhaconta;carrossel;26/09/2026;18:00;Novidades da semana;#novidades;foto1.jpg|foto2.jpg;nao`;

const TEMPLATE_CSV = `\uFEFFconta;formato;data;horario;legenda;hashtags;midias;facebook
@minhaconta;post;25/09/2026;09:30;Bom dia!;#agencia #social;foto1.jpg;sim
@minhaconta;carrossel;26/09/2026;18:00;Novidades da semana;#novidades;foto1.jpg|foto2.jpg;nao
@minhaconta;reel;27/09/2026;12:00;Novo v\u00eddeo no ar;#v\u00eddeo;video1.mp4;nao
@minhaconta;story;28/09/2026;08:00;Bastidores do dia;#bastidores;foto2.jpg;nao

# ORIENTACOES (linhas iniciadas com # sao ignoradas)
# Separador: ponto e virgula (;), TAB ou virgula \u2014 uma publicacao por linha.
# conta: @ do Instagram de uma conta ja conectada no workspace (ex.: @minhaconta).
# formato: post, carrossel, reel ou story (aceita feed, carousel, reels, stories).
# data e horario: DD/MM/AAAA e HH:MM, no fuso do workspace; a data deve ser futura.
# legenda: ate 2200 caracteres; use "" (aspas duplas) se tiver ; ou quebra de linha.
# hashtags: texto livre com #, separadas por espaco.
# midias: nome exato de um arquivo da Biblioteca; varias com | (ex.: foto1.jpg|foto2.jpg).
#   carrossel exige 2 midias ou mais; nos outros formatos so a primeira e usada.
# facebook: sim para publicar tambem na pagina do Facebook vinculada; caso contrario, nao.
#   Stories nao sao publicados no Facebook. Conta sem pagina vinculada gera aviso.`;

const TYPE_ALIAS: Record<string, string> = {
  post: "post",
  feed: "post",
  carrossel: "carousel",
  carousel: "carousel",
  reel: "reel",
  reels: "reel",
  story: "story",
  stories: "story",
};

type ParsedRow = {
  line: number;
  accountId: string | null;
  accountLabel: string;
  postType: string;
  scheduledAt: Date | null;
  caption: string;
  hashtags: string;
  mediaPaths: { path: string; type: string }[];
  toFacebook: boolean;
  errors: string[];
  warnings: string[];
};

function parseDateTime(dateRaw: string, timeRaw: string) {
  const d = dateRaw.trim();
  const t = timeRaw.trim();
  if (!d || !t) return null;
  let iso: string | null = null;
  const br = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const isoMatch = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (br) iso = `${br[3]}-${br[2]}-${br[1]}`;
  else if (isoMatch) iso = d;
  if (!iso) return null;
  if (!/^\d{2}:\d{2}$/.test(t)) return null;
  const parsed = new Date(`${iso}T${t}:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function splitLine(line: string) {
  const sep = line.includes(";") ? ";" : line.includes("\t") ? "\t" : ",";
  return line.split(sep).map((c) => c.trim());
}

export function BulkImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { data: ws } = useWorkspace();
  const { data: accounts = [] } = useAccounts(ws?.workspaceId);
  const { data: posts = [] } = usePosts(ws?.workspaceId);
  const queryClient = useQueryClient();
  const [raw, setRaw] = useState("");

  const { data: assets = [] } = useQuery({
    queryKey: ["media-assets", ws?.workspaceId],
    enabled: !!ws?.workspaceId && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("media_assets")
        .select("name, storage_path, url, media_type")
        .eq("workspace_id", ws!.workspaceId);
      if (error) throw error;
      return data;
    },
  });

  const rows = useMemo<ParsedRow[]>(() => {
    const lines = raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => !l.startsWith("#"));
    if (!lines.length) return [];
    const body = /conta/i.test(lines[0]!) && /formato|data/i.test(lines[0]!) ? lines.slice(1) : lines;
    const parsed: ParsedRow[] = [];

    body.forEach((line, index) => {
      const cols = splitLine(line);
      const [contaRaw = "", formatoRaw = "", dataRaw = "", horaRaw = "", legenda = "", tags = "", midias = "", fb = ""] = cols;
      const errors: string[] = [];
      const warnings: string[] = [];

      const username = contaRaw.replace(/^@/, "").toLowerCase();
      const account = accounts.find((a) => a.username.toLowerCase() === username);
      if (!contaRaw) errors.push("Conta não informada");
      else if (!account) errors.push(`Conta @${username} não conectada`);

      const postType = TYPE_ALIAS[formatoRaw.toLowerCase()] ?? "";
      if (!postType) errors.push(`Formato inválido: "${formatoRaw}"`);

      const scheduledAt = parseDateTime(dataRaw, horaRaw);
      if (!scheduledAt) errors.push("Data/horário inválidos (use DD/MM/AAAA e HH:MM)");
      else if (scheduledAt.getTime() < Date.now()) errors.push("Data/horário no passado");

      if (legenda.length > 2200) errors.push("Legenda acima de 2200 caracteres");

      const mediaNames = midias.split("|").map((m) => m.trim()).filter(Boolean);
      const mediaPaths: { path: string; type: string }[] = [];
      mediaNames.forEach((name) => {
        const asset = assets.find((a) => a.name.toLowerCase() === name.toLowerCase());
        if (!asset) errors.push(`Mídia "${name}" não encontrada na biblioteca`);
        else mediaPaths.push({ path: asset.storage_path ?? asset.url, type: asset.media_type });
      });
      if (!mediaPaths.length && !errors.some((e) => e.startsWith("Mídia"))) errors.push("Informe ao menos uma mídia");
      if (postType === "carousel" && mediaPaths.length < 2) errors.push("Carrossel exige 2 ou mais mídias");
      if (postType && postType !== "carousel" && mediaPaths.length > 1)
        warnings.push("Apenas a primeira mídia será usada");

      const toFacebook = /^(sim|yes|true|1)$/i.test(fb.trim());
      if (toFacebook && account && !account.facebook_page_id)
        warnings.push("Conta sem página do Facebook — será ignorado");

      parsed.push({
        line: index + 1,
        accountId: account?.id ?? null,
        accountLabel: contaRaw || "—",
        postType,
        scheduledAt,
        caption: legenda,
        hashtags: tags,
        mediaPaths: postType === "carousel" ? mediaPaths : mediaPaths.slice(0, 1),
        toFacebook: toFacebook && !!account?.facebook_page_id && postType !== "story",
        errors,
        warnings,
      });
    });

    // conflitos: mesma conta em menos de 30 minutos (no lote e com o que já existe)
    parsed.forEach((row, i) => {
      if (!row.scheduledAt || !row.accountId) return;
      const near = (other: Date) =>
        Math.abs(other.getTime() - row.scheduledAt!.getTime()) < CONFLICT_WINDOW_MINUTES * 60 * 1000;
      const inBatch = parsed.some(
        (o, j) => j !== i && o.accountId === row.accountId && o.scheduledAt && near(o.scheduledAt),
      );
      const existing = posts.some(
        (p) =>
          p.instagram_account_id === row.accountId &&
          p.scheduled_at &&
          p.status !== "published" &&
          p.status !== "failed" &&
          near(new Date(p.scheduled_at)),
      );
      if (inBatch || existing)
        row.warnings.push(`Conflito: outra publicação da mesma conta em menos de ${CONFLICT_WINDOW_MINUTES} min`);
    });

    return parsed;
  }, [raw, accounts, assets, posts]);

  const valid = rows.filter((r) => !r.errors.length);
  const invalid = rows.length - valid.length;

  const importAll = useMutation({
    mutationFn: async () => {
      if (!ws) throw new Error("Workspace indisponível");
      if (!valid.length) throw new Error("Nenhuma linha válida para importar");
      for (const row of valid) {
        const { data, error } = await supabase
          .from("posts")
          .insert({
            workspace_id: ws.workspaceId,
            instagram_account_id: row.accountId,
            user_id: ws.userId,
            caption: row.caption,
            hashtags: row.hashtags,
            post_type: row.postType as "post" | "carousel" | "reel" | "story",
            publish_to_facebook: row.toFacebook,
            timezone: ws.timezone,
            status: "scheduled" as const,
            scheduled_at: row.scheduledAt!.toISOString(),
          })
          .select("id")
          .single();
        if (error) throw error;
        const { error: mediaError } = await supabase.from("post_media").insert(
          row.mediaPaths.map((m, i) => ({
            post_id: data.id,
            media_url: m.path,
            media_type: m.type,
            position: i,
          })),
        );
        if (mediaError) throw mediaError;
        await supabase.from("post_versions").insert({
          post_id: data.id,
          workspace_id: ws.workspaceId,
          user_id: ws.userId,
          author_name: ws.name || ws.email,
          label: "Importação em lote",
          caption: row.caption,
          hashtags: row.hashtags,
          post_type: row.postType as "post" | "carousel" | "reel" | "story",
          scheduled_at: row.scheduledAt!.toISOString(),
          timezone: ws.timezone,
          publish_to_facebook: row.toFacebook,
          media: row.mediaPaths.map((m) => ({ path: m.path, type: m.type, name: m.path })),
        });
      }
      return valid.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast.success(`${count} publicação(ões) agendada(s)`);
      setRaw("");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error("Falha na importação", { description: e.message }),
  });

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-importacao-4scale.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Modelo CSV baixado");
  }

  function exportValidation() {
    if (!rows.length) return;
    const cell = (v: string) => `"${(v ?? "").replace(/"/g, '""')}"`;
    const header = [
      "linha",
      "status",
      "conta",
      "formato",
      "data",
      "horario",
      "legenda",
      "hashtags",
      "midias",
      "facebook",
      "erros",
      "avisos_conflito",
      "outros_avisos",
    ];
    const lines = rows.map((r) => {
      const conflicts = r.warnings.filter((w) => w.startsWith("Conflito"));
      const others = r.warnings.filter((w) => !w.startsWith("Conflito"));
      const status = r.errors.length ? "Erro" : conflicts.length ? "Válida com conflito" : "Válida";
      return [
        String(r.line),
        status,
        r.accountLabel,
        POST_TYPE_LABEL[r.postType] ?? r.postType,
        r.scheduledAt ? r.scheduledAt.toLocaleDateString("pt-BR") : "",
        r.scheduledAt
          ? r.scheduledAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
          : "",
        r.caption,
        r.hashtags,
        r.mediaPaths.map((m) => m.path).join(" | "),
        r.toFacebook ? "sim" : "nao",
        r.errors.join(" | "),
        conflicts.join(" | "),
        others.join(" | "),
      ]
        .map(cell)
        .join(";");
    });
    const csv = `\uFEFF${header.join(";")}\n${lines.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `validacao-importacao-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Arquivo de validação exportado");
  }

  async function handleFile(file?: File | null) {
    if (!file) return;
    setRaw(await file.text());
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar publicações em lote</DialogTitle>
          <DialogDescription>
            Cole as linhas ou envie um arquivo CSV com: conta; formato; data; horário; legenda; hashtags; mídias; facebook.
            As mídias são buscadas pelo nome na Biblioteca (separe várias com “|”).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <label className="cursor-pointer">
                <Upload className="mr-2 h-4 w-4" /> Enviar CSV
                <input
                  type="file"
                  accept=".csv,.txt,text/csv"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRaw(TEMPLATE)}>
              Usar modelo de exemplo
            </Button>
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <Download className="mr-2 h-4 w-4" /> Baixar modelo CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportValidation} disabled={!rows.length}>
              <Download className="mr-2 h-4 w-4" /> Exportar validação (CSV)
            </Button>
          </div>

          <Textarea
            rows={7}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={TEMPLATE}
            className="font-mono text-xs"
          />

          {rows.length > 0 && (
            <div className="rounded-lg border border-border">
              <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2 text-sm">
                <span className="flex items-center gap-1 text-success">
                  <CheckCircle2 className="h-4 w-4" /> {valid.length} válida(s)
                </span>
                {invalid > 0 && (
                  <span className="flex items-center gap-1 text-destructive">
                    <AlertTriangle className="h-4 w-4" /> {invalid} com erro
                  </span>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-border">
                {rows.map((row) => (
                  <div key={row.line} className="px-4 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">Linha {row.line}</span>
                      <span className="font-medium">{row.accountLabel}</span>
                      <span className="text-muted-foreground">
                        {POST_TYPE_LABEL[row.postType] ?? "Formato inválido"}
                      </span>
                      <span className="text-muted-foreground">
                        {row.scheduledAt
                          ? row.scheduledAt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
                          : "sem data"}
                      </span>
                      <span className="text-muted-foreground">{row.mediaPaths.length} mídia(s)</span>
                    </div>
                    {row.errors.map((e) => (
                      <p key={e} className="text-xs text-destructive">
                        {e}
                      </p>
                    ))}
                    {row.warnings.map((w) => (
                      <p key={w} className="text-xs text-warning">
                        {w}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => importAll.mutate()}
            disabled={!valid.length || importAll.isPending}
          >
            {importAll.isPending ? "Importando…" : `Agendar ${valid.length} publicação(ões)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
