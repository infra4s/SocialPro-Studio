import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImagePlus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { useClients } from "@/hooks/use-posts";
import { MEDIA_BUCKET, useSignedUrl } from "@/lib/media";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type Client = {
  id: string;
  name: string;
  logo_url: string | null;
  created_at: string;
  workspace_id: string;
};

const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const isExternal = (v: string) => /^https?:\/\//.test(v);

function clientInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const letters =
    words.length === 1 ? words[0]!.slice(0, 2) : `${words[0]![0]}${words[words.length - 1]![0]}`;
  return letters.toUpperCase();
}

function ClientLogo({
  name,
  logo,
  preview,
  className,
}: {
  name: string;
  logo?: string | null | undefined;
  preview?: string | null | undefined;
  className?: string | undefined;
}) {
  const stored = logo && !isExternal(logo) ? logo : null;
  const { data: signed } = useSignedUrl(preview ? null : stored);
  const src = preview ?? (logo && isExternal(logo) ? logo : signed);
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-primary/10 text-sm font-semibold text-primary",
        className ?? "h-11 w-11",
      )}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-contain" />
      ) : (
        clientInitials(name)
      )}
    </div>
  );
}

async function removeLogoFile(path: string | null | undefined) {
  if (path && !isExternal(path)) await supabase.storage.from(MEDIA_BUCKET).remove([path]);
}

function ClientsPage() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const { data: clients = [], isLoading } = useClients(ws?.workspaceId);
  const canManage = ws?.role === "admin" || ws?.role === "editor";

  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Client | "new" | null>(null);
  const [deleting, setDeleting] = useState<Client | null>(null);
  const [name, setName] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: accountCounts = {} } = useQuery({
    queryKey: ["client-account-counts", ws?.workspaceId],
    enabled: !!ws?.workspaceId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("instagram_accounts")
        .select("client_id")
        .eq("workspace_id", ws!.workspaceId)
        .not("client_id", "is", null);
      if (error) throw error;
      const counts: Record<string, number> = {};
      for (const r of data) if (r.client_id) counts[r.client_id] = (counts[r.client_id] ?? 0) + 1;
      return counts;
    },
  });

  function openEditor(c: Client | "new") {
    setEditing(c);
    setName(c === "new" ? "" : c.name);
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(false);
  }

  function pickLogo(file: File | undefined) {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error("Use uma imagem JPG, PNG, WEBP ou SVG.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("O logo deve ter no máximo 2 MB.");
      return;
    }
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
    setRemoveLogo(false);
  }

  function clearLogo() {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(true);
  }

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["clients"] });
    queryClient.invalidateQueries({ queryKey: ["client-account-counts"] });
    queryClient.invalidateQueries({ queryKey: ["accounts"] });
    queryClient.invalidateQueries({ queryKey: ["posts"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!ws || !editing) return;
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Informe o nome do cliente.");
      if (trimmed.length > 120) throw new Error("O nome deve ter no máximo 120 caracteres.");
      // Ao editar sem trocar o nome, apenas atualiza (há clientes antigos que diferem só em maiúsculas).
      const renamed = editing === "new" || editing.name.trim() !== trimmed;
      const duplicate =
        renamed &&
        clients.some(
          (c) =>
            c.name.trim().toLowerCase() === trimmed.toLowerCase() &&
            (editing === "new" || c.id !== editing.id),
        );
      if (duplicate) throw new Error("Já existe um cliente com esse nome.");

      const previous = editing === "new" ? null : editing.logo_url;
      let logo_url: string | null = previous;
      if (logoFile) {
        const ext = logoFile.name.split(".").pop()?.toLowerCase() ?? "png";
        const path = `${ws.workspaceId}/clients/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, logoFile, {
          contentType: logoFile.type,
          upsert: false,
        });
        if (error) throw error;
        logo_url = path;
      } else if (removeLogo) {
        logo_url = null;
      }

      if (editing === "new") {
        const { error } = await supabase
          .from("clients")
          .insert({ workspace_id: ws.workspaceId, name: trimmed, logo_url });
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("clients")
          .update({ name: trimmed, logo_url })
          .eq("id", editing.id)
          .select("id");
        if (error) throw error;
        if (!data?.length)
          throw new Error("O cliente não foi atualizado. Verifique sua permissão.");
      }
      if (previous && previous !== logo_url) await removeLogoFile(previous).catch(() => undefined);
      return editing === "new";
    },
    onSuccess: (created) => {
      toast.success(created ? "Cliente cadastrado" : "Cliente atualizado");
      setEditing(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (c: Client) => {
      const { data, error } = await supabase.from("clients").delete().eq("id", c.id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("O cliente não foi excluído. Verifique sua permissão.");
      await removeLogoFile(c.logo_url).catch(() => undefined);
    },
    onSuccess: () => {
      toast.success("Cliente excluído");
      setDeleting(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const q = search.trim().toLowerCase();
  const filtered = (clients as Client[]).filter((c) => !q || c.name.toLowerCase().includes(q));
  const editingClient = editing && editing !== "new" ? editing : null;
  const deletingCount = deleting ? (accountCounts[deleting.id] ?? 0) : 0;

  return (
    <AppShell title="Clientes">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente"
            className="pl-9"
          />
        </div>
        {canManage && (
          <Button size="sm" onClick={() => openEditor("new")}>
            <Plus className="mr-1.5 h-4 w-4" /> Novo cliente
          </Button>
        )}
      </div>

      <div className="panel divide-y divide-border overflow-hidden">
        {filtered.map((c) => {
          const count = accountCounts[c.id] ?? 0;
          return (
            <div key={c.id} className="flex items-center gap-3 px-4 py-3">
              <ClientLogo name={c.name} logo={c.logo_url} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">
                  {count === 0 ? "Nenhuma conta" : count === 1 ? "1 conta" : `${count} contas`} ·
                  Desde {formatDate(c.created_at)}
                </p>
              </div>
              {canManage && (
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditor(c)}
                    title="Editar cliente"
                  >
                    <Pencil className="h-4 w-4 sm:mr-1.5" />
                    <span className="hidden sm:inline">Editar</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleting(c)}
                    title="Excluir cliente"
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
        {!filtered.length && (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {isLoading
              ? "Carregando..."
              : q
                ? "Nenhum cliente encontrado."
                : "Nenhum cliente cadastrado."}
          </p>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(v) => !v && !save.isPending && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingClient ? "Editar cliente" : "Novo cliente"}</DialogTitle>
            <DialogDescription>
              O logo aparece na lista de clientes. Sem logo, mostramos as iniciais.
            </DialogDescription>
          </DialogHeader>
          <form
            id="client-form"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <div className="flex items-center gap-4">
              <ClientLogo
                name={name || "?"}
                logo={removeLogo ? null : editingClient?.logo_url}
                preview={logoPreview}
                className="h-16 w-16 text-lg"
              />
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  className="hidden"
                  onChange={(e) => {
                    pickLogo(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus className="mr-1.5 h-4 w-4" />{" "}
                  {logoPreview || (editingClient?.logo_url && !removeLogo)
                    ? "Trocar logo"
                    : "Enviar logo"}
                </Button>
                {(logoPreview || (editingClient?.logo_url && !removeLogo)) && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearLogo}>
                    <X className="mr-1.5 h-4 w-4" /> Remover
                  </Button>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-name">Nome</Label>
              <Input
                id="client-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                autoFocus
              />
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={save.isPending}>
              Cancelar
            </Button>
            <Button type="submit" form="client-form" disabled={save.isPending}>
              {save.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleting}
        onOpenChange={(v) => !v && !remove.isPending && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir cliente?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.name}" será excluído.
              {deletingCount > 0 &&
                ` ${deletingCount === 1 ? "A conta vinculada continua conectada" : `As ${deletingCount} contas vinculadas continuam conectadas`}, mas fica sem cliente.`}{" "}
              Os links de aprovação desse cliente deixam de funcionar. Essa ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting);
              }}
            >
              {remove.isPending ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

export default ClientsPage;
