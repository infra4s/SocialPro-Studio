import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Search, Trash2, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { MediaThumb } from "@/components/media-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { MEDIA_BUCKET, uploadMedia } from "@/lib/media";
import { formatDate } from "@/lib/format";
import { canManageMedia } from "@/lib/deletion-rules";


function LibraryPage() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);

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
    mutationFn: async (asset: { id: string; storage_path: string | null; user_id: string; workspace_id: string }) => {
      if (!canManageMedia(ws, asset)) throw new Error("Você não tem permissão para excluir esta mídia.");
      if (asset.storage_path) {
        const { data, error } = await supabase.storage.from(MEDIA_BUCKET).remove([asset.storage_path]);
        if (error) throw error;
        if (!data?.length) throw new Error("O arquivo não foi excluído. Verifique sua permissão.");
      }
      const { data, error } = await supabase.from("media_assets").delete().eq("id", asset.id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("A mídia não foi excluída. Verifique sua permissão.");
    },
    onSuccess: () => {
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
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar mídia" className="pl-9" />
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
              <UploadCloud className="mr-1.5 h-4 w-4" /> {uploading ? "Enviando..." : "Enviar mídia"}
            </span>
          </Button>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {filtered.map((a) => (
          <div key={a.id} className="panel overflow-hidden">
            <MediaThumb path={a.storage_path ?? a.url} mediaType={a.media_type} className="h-36 w-full" />
            <div className="space-y-1 p-2">
              <p className="truncate text-xs font-medium">{a.name}</p>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">{formatDate(a.created_at)}</span>
                {canManageMedia(ws, a) && (
                  <Button variant="ghost" size="icon" title="Excluir mídia" disabled={remove.isPending} onClick={() => remove.mutate(a)} className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        ))}
        {!filtered.length && (
          <p className="col-span-full panel p-10 text-center text-sm text-muted-foreground">
            Nenhuma mídia encontrada.
          </p>
        )}
      </div>
    </AppShell>
  );
}

export default LibraryPage;
