import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Search, Trash2, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { MediaThumb } from "@/components/media-thumb";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { MEDIA_BUCKET, isVideo, uploadMedia, useSignedUrl } from "@/lib/media";
import { formatDate } from "@/lib/format";
import { canManageMedia } from "@/lib/deletion-rules";

type Asset = {
  id: string;
  name: string;
  url: string;
  storage_path: string | null;
  media_type: string | null;
  size_bytes: number | null;
  created_at: string;
  user_id: string;
  workspace_id: string;
};

function formatSize(bytes: number | null) {
  if (!bytes) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function MediaPreview({ asset }: { asset: Asset }) {
  const { data: url, isLoading } = useSignedUrl(asset.storage_path ?? asset.url);
  if (isLoading) return <div className="h-[60vh] w-full animate-pulse rounded-md bg-muted" />;
  if (!url)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Não foi possível carregar a mídia.
      </p>
    );
  return isVideo(asset.media_type) ? (
    <video src={url} controls autoPlay className="max-h-[70vh] w-full rounded-md bg-black" />
  ) : (
    <img src={url} alt={asset.name} className="max-h-[70vh] w-full rounded-md object-contain" />
  );
}

function LibraryPage() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<Asset | null>(null);
  const [deleting, setDeleting] = useState<Asset | null>(null);

  const { data: assets = [] } = useQuery({
    queryKey: ["media-assets", ws?.workspaceId],
    enabled: !!ws?.workspaceId,
    queryFn: async () => {
      if (!ws) return [];
      const { data, error } = await supabase
        .from("media_assets")
        .select("*")
        .eq("workspace_id", ws.workspaceId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const remove = useMutation({
    mutationFn: async (asset: {
      id: string;
      storage_path: string | null;
      user_id: string;
      workspace_id: string;
    }) => {
      if (!canManageMedia(ws, asset))
        throw new Error("Você não tem permissão para excluir esta mídia.");
      if (asset.storage_path) {
        const { data, error } = await supabase.storage
          .from(MEDIA_BUCKET)
          .remove([asset.storage_path]);
        if (error) throw error;
        if (!data?.length) throw new Error("O arquivo não foi excluído. Verifique sua permissão.");
      }
      const { data, error } = await supabase
        .from("media_assets")
        .delete()
        .eq("id", asset.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("A mídia não foi excluída. Verifique sua permissão.");
    },
    onSuccess: () => {
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ["media-assets"] });
      toast.success("Mídia excluída");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function handleFiles(files: FileList | null) {
    if (!files?.length || !ws) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const path = await uploadMedia(ws.workspaceId, file);
        await supabase.from("media_assets").insert({
          workspace_id: ws.workspaceId,
          user_id: ws.userId,
          name: file.name,
          url: path,
          storage_path: path,
          media_type: file.type,
          size_bytes: file.size,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["media-assets"] });
      toast.success("Upload concluído");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  const filtered = assets.filter((a) => a.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <AppShell title="Biblioteca">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar mídia"
            className="pl-9"
          />
        </div>
        <label>
          <input
            type="file"
            multiple
            className="hidden"
            accept="image/jpeg,image/png,video/mp4"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <Button asChild size="sm">
            <span>
              <UploadCloud className="mr-1.5 h-4 w-4" />{" "}
              {uploading ? "Enviando..." : "Enviar mídia"}
            </span>
          </Button>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {filtered.map((a) => (
          <div key={a.id} className="panel flex flex-col overflow-hidden">
            <button
              type="button"
              onClick={() => setViewing(a)}
              className="block"
              title="Visualizar mídia"
            >
              <MediaThumb
                path={a.storage_path ?? a.url}
                mediaType={a.media_type}
                className="h-36 w-full rounded-none"
              />
            </button>
            <div className="space-y-0.5 p-2">
              <p className="truncate text-xs font-medium" title={a.name}>
                {a.name}
              </p>
              <p className="text-[11px] text-muted-foreground">{formatDate(a.created_at)}</p>
            </div>
            <div className="mt-auto flex gap-2 border-t border-border p-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 flex-1 px-2 text-xs"
                onClick={() => setViewing(a)}
              >
                <Eye className="mr-1 h-3.5 w-3.5" /> Visualizar
              </Button>
              {canManageMedia(ws, a) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 flex-1 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={remove.isPending}
                  onClick={() => setDeleting(a)}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> Excluir
                </Button>
              )}
            </div>
          </div>
        ))}
        {!filtered.length && (
          <p className="col-span-full panel p-10 text-center text-sm text-muted-foreground">
            Nenhuma mídia encontrada.
          </p>
        )}
      </div>

      <Dialog open={!!viewing} onOpenChange={(v) => !v && setViewing(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">{viewing?.name}</DialogTitle>
            <DialogDescription>
              {viewing &&
                [formatDate(viewing.created_at), formatSize(viewing.size_bytes)]
                  .filter(Boolean)
                  .join(" · ")}
            </DialogDescription>
          </DialogHeader>
          {viewing && <MediaPreview asset={viewing} />}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleting}
        onOpenChange={(v) => !v && !remove.isPending && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir mídia?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.name}" será removida da biblioteca. Essa ação não pode ser desfeita.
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

export default LibraryPage;
