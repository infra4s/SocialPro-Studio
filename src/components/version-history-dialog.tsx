import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { POST_TYPE_LABEL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PostSnapshot = {
  caption: string;
  hashtags: string;
  post_type: "post" | "carousel" | "reel" | "story";
  scheduled_at: string | null;
  timezone: string;
  location_id: string | null;
  location_name: string | null;
  publish_to_facebook: boolean;
  media: Array<{ path: string; type: string; name: string }>;
};

type VersionRow = PostSnapshot & {
  id: string;
  label: string | null;
  author_name: string | null;
  created_at: string;
};

function describe(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return String(value);
}

function diffRows(from: PostSnapshot, to: PostSnapshot) {
  const fields: Array<{ label: string; a: unknown; b: unknown }> = [
    { label: "Legenda", a: from.caption, b: to.caption },
    { label: "Hashtags", a: from.hashtags, b: to.hashtags },
    { label: "Formato", a: POST_TYPE_LABEL[from.post_type], b: POST_TYPE_LABEL[to.post_type] },
    {
      label: "Agendamento",
      a: from.scheduled_at ? formatDateTime(from.scheduled_at) : null,
      b: to.scheduled_at ? formatDateTime(to.scheduled_at) : null,
    },
    { label: "Fuso horário", a: from.timezone, b: to.timezone },
    { label: "Localização", a: from.location_name, b: to.location_name },
    { label: "Também no Facebook", a: from.publish_to_facebook, b: to.publish_to_facebook },
    {
      label: "Mídias",
      a: `${from.media.length} arquivo(s)`,
      b: `${to.media.length} arquivo(s)`,
    },
  ];
  return fields.map((f) => ({ ...f, changed: describe(f.a) !== describe(f.b) }));
}

export function VersionHistoryDialog({
  open,
  onOpenChange,
  postId,
  current,
  canRestore,
  onRestore,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  postId: string;
  current: PostSnapshot;
  canRestore: boolean;
  onRestore: (snapshot: PostSnapshot) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ["post-versions", postId],
    enabled: open && !!postId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("post_versions")
        .select("*")
        .eq("post_id", postId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((v) => ({
        ...v,
        media: Array.isArray(v.media) ? (v.media as PostSnapshot["media"]) : [],
      })) as VersionRow[];
    },
  });

  const chosen = versions.find((v) => v.id === selected) ?? null;
  const rows = chosen ? diffRows(chosen, current) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" /> Histórico de versões
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          <div className="space-y-2">
            {isLoading && <p className="text-xs text-muted-foreground">Carregando...</p>}
            {!isLoading && !versions.length && (
              <p className="text-xs text-muted-foreground">
                Nenhuma versão salva ainda. Cada vez que você salvar esta publicação uma versão será registrada.
              </p>
            )}
            {versions.map((v, i) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelected(v.id)}
                className={cn(
                  "w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                  selected === v.id
                    ? "border-primary bg-primary/10"
                    : "border-border hover:border-primary/40",
                )}
              >
                <span className="block font-medium">Versão {versions.length - i}</span>
                <span className="block text-[11px] text-muted-foreground">{formatDateTime(v.created_at)}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {v.author_name ?? "Membro"}
                  {v.label ? ` · ${v.label}` : ""}
                </span>
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {!chosen && (
              <p className="text-sm text-muted-foreground">
                Selecione uma versão para comparar com o conteúdo atual do editor.
              </p>
            )}
            {chosen && (
              <>
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full text-sm">
                    <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Campo</th>
                        <th className="px-3 py-2">Versão selecionada</th>
                        <th className="px-3 py-2">Atual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((r) => (
                        <tr key={r.label} className={r.changed ? "bg-primary/5" : undefined}>
                          <td className="px-3 py-2 text-muted-foreground">{r.label}</td>
                          <td className="whitespace-pre-wrap px-3 py-2">{describe(r.a)}</td>
                          <td
                            className={cn(
                              "whitespace-pre-wrap px-3 py-2",
                              r.changed && "font-medium text-primary",
                            )}
                          >
                            {describe(r.b)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!rows.some((r) => r.changed) && (
                  <p className="text-xs text-muted-foreground">Esta versão é igual ao conteúdo atual.</p>
                )}
                <Button
                  size="sm"
                  disabled={!canRestore}
                  onClick={() => {
                    const { id, label, author_name, created_at, ...snapshot } = chosen;
                    void id;
                    void label;
                    void author_name;
                    void created_at;
                    onRestore(snapshot);
                    onOpenChange(false);
                  }}
                >
                  <RotateCcw className="mr-1.5 h-4 w-4" /> Restaurar esta versão
                </Button>
                {!canRestore && (
                  <p className="text-xs text-muted-foreground">
                    Só é possível restaurar antes do agendamento. Cancele o agendamento para editar.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
