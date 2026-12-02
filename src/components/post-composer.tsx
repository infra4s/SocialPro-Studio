import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Facebook,
  Heart,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  Send as SendIcon,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { AccountPicker } from "@/components/account-picker";
import { metaPublish, searchPlaces, type PlaceResult } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { useAccounts } from "@/hooks/use-posts";
import { isVideo, uploadMedia, useSignedUrl } from "@/lib/media";
import { POST_TYPE_LABEL, TIMEZONES } from "@/lib/format";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { ApprovalBadge } from "@/components/status-badge";
import { VersionHistoryDialog, type PostSnapshot } from "@/components/version-history-dialog";
import { PublishProgressToast, PUBLISH_TOAST_ID } from "@/components/publish-progress-toast";
import { cn } from "@/lib/utils";
import { canManageMedia } from "@/lib/deletion-rules";


type MediaItem = { path: string; type: string; name: string };

const EMOJIS = ["🔥", "✨", "🚀", "💡", "❤️", "🙌", "📈", "🎯", "😍", "👇"];
const FORMATS: Array<{ value: "post" | "carousel" | "reel" | "story"; hint: string }> = [
  { value: "post", hint: "1 imagem" },
  { value: "carousel", hint: "2 a 10 mídias" },
  { value: "reel", hint: "vídeo vertical" },
  { value: "story", hint: "24 horas" },
];

function PreviewMedia({ item }: { item: MediaItem }) {
  const { data: url } = useSignedUrl(item.path);
  if (!url) return <div className="aspect-square w-full animate-pulse bg-muted" />;
  return isVideo(item.type) ? (
    <video src={url} className="aspect-square w-full object-cover" controls muted playsInline />
  ) : (
    <img src={url} alt="" className="aspect-square w-full object-cover" />
  );
}

function Thumb({ item }: { item: MediaItem }) {
  const { data: url } = useSignedUrl(item.path);
  return url && !isVideo(item.type) ? (
    <img src={url} alt="" className="h-16 w-16 rounded-md object-cover" />
  ) : (
    <div className="flex h-16 w-16 items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground">
      {isVideo(item.type) ? "vídeo" : "..."}
    </div>
  );
}

export function PostComposer({
  open,
  onOpenChange,
  postId,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  postId?: string | null;
  defaultDate?: string | null;
}) {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();

  const [accountId, setAccountId] = useState<string>("");
  const [format, setFormat] = useState<"post" | "carousel" | "reel" | "story">("post");
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [mode, setMode] = useState<"now" | "schedule">("schedule");
  const [date, setDate] = useState(defaultDate ?? "");
  const [time, setTime] = useState("09:00");
  const [timezone, setTimezone] = useState(ws?.timezone ?? "America/Sao_Paulo");
  const [uploading, setUploading] = useState(false);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [locationName, setLocationName] = useState<string | null>(null);
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<PlaceResult[]>([]);
  const [placeNotice, setPlaceNotice] = useState<string | null>(null);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [toFacebook, setToFacebook] = useState(false);
  const [approvalStatus, setApprovalStatus] = useState<string>("not_required");
  const [postStatus, setPostStatus] = useState<string>("draft");
  const [historyOpen, setHistoryOpen] = useState(false);



  const { data: accounts = [] } = useAccounts(ws?.workspaceId);

  useEffect(() => {
    if (!open) return;
    setTimezone(ws?.timezone ?? "America/Sao_Paulo");
    if (defaultDate) setDate(defaultDate);
    if (!postId) return;
    (async () => {
      const { data: post } = await supabase.from("posts").select("*").eq("id", postId).maybeSingle();
      const { data: items } = await supabase
        .from("post_media")
        .select("*")
        .eq("post_id", postId)
        .order("position");
      if (post) {
        setAccountId(post.instagram_account_id ?? "");
        setFormat(post.post_type);
        setCaption(post.caption ?? "");
        setHashtags(post.hashtags ?? "");
        if (post.scheduled_at) {
          const d = new Date(post.scheduled_at);
          setDate(d.toISOString().slice(0, 10));
          setTime(d.toTimeString().slice(0, 5));
        }
        setTimezone(post.timezone);
        setLocationId(post.location_id ?? null);
        setLocationName(post.location_name ?? null);
        setToFacebook(post.publish_to_facebook ?? false);
        setApprovalStatus(post.approval_status ?? "not_required");
        setPostStatus(post.status ?? "draft");

      }
      setMedia((items ?? []).map((m) => ({ path: m.media_url, type: m.media_type, name: m.media_url })));
    })();
  }, [open, postId, defaultDate, ws?.timezone]);

  useEffect(() => {
    const q = placeQuery.trim();
    if (!accountId || q.length < 2) {
      setPlaces([]);
      setPlaceNotice(null);
      return;
    }
    let cancelled = false;
    setSearchingPlaces(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchPlaces({ accountId, query: q });
        if (cancelled) return;
        setPlaces(res.places);
        setPlaceNotice(res.notice ?? (res.places.length ? null : "Nenhum local encontrado."));
      } catch (e) {
        if (!cancelled) setPlaceNotice((e as Error).message);
      } finally {
        if (!cancelled) setSearchingPlaces(false);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setSearchingPlaces(false);
      clearTimeout(timer);
    };
  }, [placeQuery, accountId]);

  function reset() {
    setAccountId("");
    setFormat("post");
    setCaption("");
    setHashtags("");
    setMedia([]);
    setMode("schedule");
    setDate(defaultDate ?? "");
    setTime("09:00");
    setLocationId(null);
    setToFacebook(false);
    setApprovalStatus("not_required");
    setPostStatus("draft");

    setLocationName(null);
    setPlaceQuery("");
    setPlaces([]);
    setPlaceNotice(null);
  }

  const account = accounts.find((a) => a.id === accountId);
  const scheduledAt = useMemo(() => (date && time ? new Date(`${date}T${time}:00`) : null), [date, time]);

  async function handleFiles(files: FileList | null) {
    if (!files?.length || !ws) return;
    setUploading(true);
    try {
      const uploaded: MediaItem[] = [];
      for (const file of Array.from(files)) {
        const path = await uploadMedia(ws.workspaceId, file);
        uploaded.push({ path, type: file.type, name: file.name });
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
      setMedia((prev) => (format === "carousel" ? [...prev, ...uploaded] : uploaded.slice(0, 1)));
      queryClient.invalidateQueries({ queryKey: ["media-assets"] });
    } catch (e) {
      toast.error("Falha no upload", { description: (e as Error).message });
    } finally {
      setUploading(false);
    }
  }

  function move(index: number, dir: -1 | 1) {
    setMedia((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  const save = useMutation({
    mutationFn: async (action: "draft" | "scheduled" | "processing" | "review") => {
      // "Publicar agora" = agenda para agora e dispara meta-publish em seguida.
      const status: "draft" | "scheduled" | "processing" =
        action === "review" ? "draft" : action === "processing" ? "scheduled" : action;
      const publishNow = action === "processing";
      if (!ws) throw new Error("Workspace indisponível");
      if (!accountId) throw new Error("Selecione a conta do Instagram");
      if (status !== "draft" && !media.length) throw new Error("Envie pelo menos uma mídia");
      if (status === "scheduled" && !publishNow && !scheduledAt) throw new Error("Informe data e horário");
      if (publishNow) {
        toast.custom(() => <PublishProgressToast />, { id: PUBLISH_TOAST_ID, duration: Infinity });
      }

      const payload = {
        workspace_id: ws.workspaceId,
        instagram_account_id: accountId,
        user_id: ws.userId,
        caption,
        hashtags,
        post_type: format,
        location_id: locationId,
        location_name: locationName,
        publish_to_facebook: toFacebook && format !== "story" && !!account?.facebook_page_id,
        timezone,
        status,
        approval_status:
          action === "review"
            ? ("pending" as const)
            : (approvalStatus as "not_required" | "pending" | "approved" | "changes_requested"),
        approval_requested_at: action === "review" ? new Date().toISOString() : null,
        scheduled_at: publishNow ? new Date().toISOString() : status === "scheduled" ? scheduledAt!.toISOString() : scheduledAt?.toISOString() ?? null,
      };

      let id = postId ?? null;
      if (id) {
        const { data: existing, error: readError } = await supabase.from("posts").select("user_id, workspace_id").eq("id", id).single();
        if (readError) throw readError;
        if (!existing || !canManageMedia(ws, existing)) throw new Error("Você não tem permissão para alterar as mídias desta publicação.");
        const { workspace_id: _workspace, user_id: _author, ...changes } = payload;
        const { error } = await supabase.from("posts").update(changes).eq("id", id);
        if (error) throw error;
        const { error: mediaDeleteError } = await supabase.from("post_media").delete().eq("post_id", id);
        if (mediaDeleteError) throw mediaDeleteError;
      } else {
        const { data, error } = await supabase.from("posts").insert(payload).select("id").single();
        if (error) throw error;
        id = data.id;
      }

      if (media.length) {
        const { error } = await supabase.from("post_media").insert(
          media.map((m, i) => ({ post_id: id!, media_url: m.path, media_type: m.type, position: i })),
        );
        if (error) throw error;
      }

      await supabase.from("post_versions").insert({
        post_id: id!,
        workspace_id: ws.workspaceId,
        user_id: ws.userId,
        author_name: ws.name || ws.email,
        label:
          action === "review"
            ? "Enviada para aprovação"
            : action === "draft"
              ? "Rascunho salvo"
              : action === "scheduled"
                ? "Agendamento"
                : "Publicação imediata",
        caption: payload.caption,
        hashtags: payload.hashtags,
        post_type: payload.post_type,
        scheduled_at: payload.scheduled_at,
        timezone: payload.timezone,
        location_id: payload.location_id,
        location_name: payload.location_name,
        publish_to_facebook: payload.publish_to_facebook,
        media: media.map((m) => ({ path: m.path, type: m.type, name: m.name })),
      });

      if (action === "review" && ws) {
        await supabase.from("post_comments").insert({
          post_id: id!,
          workspace_id: ws.workspaceId,
          user_id: ws.userId,
          author_name: ws.name || ws.email,
          body: "",
          kind: "submission",
        });
      }
      if (publishNow) {
        const r = await metaPublish({ postId: id! });
        if (r.status === "failed") {
          queryClient.invalidateQueries({ queryKey: ["posts"] });
          throw new Error(`Falha ao publicar: ${r.message}`);
        }
      }
      return { id, action };
    },
    onSuccess: ({ id, action }) => {
      if (action === "processing") toast.dismiss(PUBLISH_TOAST_ID);
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["post-versions", id] });
      toast.success(
        action === "review"
          ? "Enviada para aprovação"
          : action === "draft"
          ? "Rascunho salvo"
          : action === "scheduled"
            ? "Publicação agendada"
            : "Publicado no Instagram",
      );
      onOpenChange(false);
      reset();
    },
    onError: (e: Error) => {
      toast.dismiss(PUBLISH_TOAST_ID);
      toast.error(e.message);
    },
  });

  const total = caption.length + (hashtags ? hashtags.length + 1 : 0);

  const currentSnapshot: PostSnapshot = {
    caption,
    hashtags,
    post_type: format,
    scheduled_at: mode === "schedule" && scheduledAt ? scheduledAt.toISOString() : null,
    timezone,
    location_id: locationId,
    location_name: locationName,
    publish_to_facebook: toFacebook,
    media,
  };

  function restoreSnapshot(s: PostSnapshot) {
    setCaption(s.caption ?? "");
    setHashtags(s.hashtags ?? "");
    setFormat(s.post_type);
    setTimezone(s.timezone);
    setLocationId(s.location_id);
    setLocationName(s.location_name);
    setToFacebook(s.publish_to_facebook);
    setMedia(s.media ?? []);
    if (s.scheduled_at) {
      const d = new Date(s.scheduled_at);
      setDate(d.toISOString().slice(0, 10));
      setTime(d.toTimeString().slice(0, 5));
    }
    toast.success("Versão restaurada no editor. Salve para confirmar.");
  }


  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-8">
            <DialogTitle>{postId ? "Editar publicação" : "Nova publicação"}</DialogTitle>
            {postId && (
              <Button variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
                <History className="mr-1.5 h-4 w-4" /> Histórico de versões
              </Button>
            )}
          </div>
        </DialogHeader>


        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Publicar em *</Label>
              <AccountPicker accounts={accounts} value={accountId} onChange={setAccountId} />
              {!accounts.length && <p className="text-xs text-muted-foreground">Nenhuma conta conectada. Conecte em Contas.</p>}
            </div>

            <div className="space-y-2">
              <Label>Formato</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {FORMATS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFormat(f.value)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                      format === f.value
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:border-primary/40",
                    )}
                  >
                    <span className="block font-medium">{POST_TYPE_LABEL[f.value]}</span>
                    <span className="block text-[11px] text-muted-foreground">{f.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Mídia</Label>
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFiles(e.dataTransfer.files);
                }}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-surface/40 px-4 py-8 text-center text-sm text-muted-foreground transition-colors hover:border-primary/50"
              >
                <UploadCloud className="h-6 w-6 text-primary" />
                {uploading ? "Enviando..." : "Arraste arquivos aqui ou clique para enviar"}
                <span className="text-[11px]">JPG, PNG ou MP4</span>
                <input
                  type="file"
                  className="hidden"
                  accept="image/jpeg,image/png,video/mp4"
                  multiple={format === "carousel"}
                  onChange={(e) => handleFiles(e.target.files)}
                />
              </label>

              {!!media.length && (
                <div className="flex flex-wrap gap-3">
                  {media.map((m, i) => (
                    <div key={m.path} className="space-y-1">
                      <Thumb item={m} />
                      <div className="flex items-center justify-between gap-1">
                        {format === "carousel" ? (
                          <>
                            <button type="button" onClick={() => move(i, -1)} className="text-muted-foreground hover:text-foreground">
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                            <span className="text-[10px] text-muted-foreground">{i + 1}</span>
                            <button type="button" onClick={() => move(i, 1)} className="text-muted-foreground hover:text-foreground">
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">1</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setMedia((p) => p.filter((x) => x.path !== m.path))}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Legenda</Label>
                <Button variant="outline" size="sm" disabled title="Em breve">
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Gerar legenda com IA
                </Button>
              </div>
              <Textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={6}
                maxLength={2200}
                placeholder="Escreva a legenda da publicação..."
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1">
                  {EMOJIS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => setCaption((c) => c + e)}
                      className="rounded px-1 text-base hover:bg-secondary"
                    >
                      {e}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">{total}/2200 caracteres</span>
              </div>
              <Input
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#marketing #agencia #4scale"
              />
            </div>

            <div className="space-y-2">
              <Label>Localização</Label>
              {locationName ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface/40 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-primary" />
                    {locationName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLocationId(null);
                      setLocationName(null);
                      setPlaceQuery("");
                    }}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={placeQuery}
                      onChange={(e) => setPlaceQuery(e.target.value)}
                      placeholder={accountId ? "Buscar um local..." : "Selecione a conta para buscar locais"}
                      disabled={!accountId}
                      className="pl-9"
                    />
                    {searchingPlaces && (
                      <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  {!!places.length && (
                    <div className="max-h-48 overflow-y-auto rounded-lg border border-border">
                      {places.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setLocationId(p.id);
                            setLocationName(p.name);
                            setPlaces([]);
                            setPlaceQuery("");
                          }}
                          className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-secondary"
                        >
                          <span>{p.name}</span>
                          {p.address && <span className="text-[11px] text-muted-foreground">{p.address}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {placeNotice && <p className="text-xs text-muted-foreground">{placeNotice}</p>}
                </>
              )}
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-border bg-surface/40 p-3">
              <Checkbox
                id="fb-crosspost"
                checked={toFacebook}
                disabled={!account?.facebook_page_id || format === "story"}
                onCheckedChange={(v) => setToFacebook(v === true)}
              />
              <div className="space-y-0.5">
                <Label htmlFor="fb-crosspost" className="flex items-center gap-2">
                  <Facebook className="h-4 w-4 text-primary" /> Publicar também no Facebook
                </Label>
                <p className="text-xs text-muted-foreground">
                  {!account
                    ? "Selecione a conta para ver a página vinculada."
                    : !account.facebook_page_id
                      ? "Nenhuma página do Facebook vinculada a esta conta. Reconecte a conta autorizando a página."
                      : format === "story"
                        ? "Stories não são publicados no Facebook."
                        : `Será publicado na página ${account.facebook_page_name ?? "vinculada"}.`}
                </p>
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <Label>Publicação</Label>
              <div className="flex gap-2">
                <Button variant={mode === "now" ? "default" : "outline"} size="sm" onClick={() => setMode("now")}>
                  Publicar agora
                </Button>
                <Button
                  variant={mode === "schedule" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMode("schedule")}
                >
                  Agendar publicação
                </Button>
              </div>

              {mode === "schedule" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Data</Label>
                    <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Horário</Label>
                    <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Fuso horário</Label>
                    <Select value={timezone} onValueChange={setTimezone}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TIMEZONES.map((tz) => (
                          <SelectItem key={tz} value={tz}>
                            {tz}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {account && (
                <p className="rounded-lg border border-primary/25 bg-primary/10 px-3 py-2 text-sm">
                  {mode === "schedule" && scheduledAt
                    ? `Você está agendando esta publicação para @${account.username} em ${scheduledAt.toLocaleDateString("pt-BR")} às ${scheduledAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`
                    : `Você está publicando agora na conta @${account.username}.`}
                </p>
              )}

              {approvalStatus !== "not_required" && (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-surface/40 px-3 py-2">
                  <ApprovalBadge status={approvalStatus} />
                  <span className="text-xs text-muted-foreground">
                    {approvalStatus === "pending"
                      ? "Um revisor precisa aprovar antes do agendamento."
                      : approvalStatus === "changes_requested"
                        ? "Ajuste a publicação e envie novamente para aprovação."
                        : "Revisão concluída, pode agendar."}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => save.mutate("draft")} disabled={save.isPending}>
                  Salvar rascunho
                </Button>
                <Button variant="outline" onClick={() => save.mutate("review")} disabled={save.isPending || uploading}>
                  Enviar para aprovação
                </Button>
                <Button
                  onClick={() => save.mutate(mode === "schedule" ? "scheduled" : "processing")}
                  disabled={
                    save.isPending ||
                    uploading ||
                    approvalStatus === "pending" ||
                    approvalStatus === "changes_requested"
                  }
                >
                  {mode === "schedule" ? "Agendar publicação" : "Publicar agora"}
                </Button>
              </div>
            </div>
          </div>

          <aside className="space-y-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Prévia</p>
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="flex items-center gap-2 px-3 py-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-[10px] uppercase">
                  {(account?.username ?? "ig").slice(0, 2)}
                </div>
                <div className="leading-tight">
                  <span className="block text-sm font-medium">@{account?.username ?? "suaconta"}</span>
                  {locationName && (
                    <span className="block text-[11px] text-muted-foreground">{locationName}</span>
                  )}
                </div>
              </div>
              {media[0] ? (
                <PreviewMedia item={media[0]} />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center bg-muted text-xs text-muted-foreground">
                  Prévia da mídia
                </div>
              )}
              <div className="flex gap-3 px-3 py-2 text-muted-foreground">
                <Heart className="h-4 w-4" />
                <MessageCircle className="h-4 w-4" />
                <SendIcon className="h-4 w-4" />
              </div>
              <p className="whitespace-pre-wrap px-3 pb-4 text-sm">
                <span className="font-medium">@{account?.username ?? "suaconta"}</span>{" "}
                {caption || "Sua legenda aparece aqui."}
                {hashtags && <span className="block pt-1 text-info">{hashtags}</span>}
              </p>
            </div>
          </aside>
        </div>

        {postId && (
          <VersionHistoryDialog
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            postId={postId}
            current={currentSnapshot}
            canRestore={postStatus !== "published" && postStatus !== "processing"}
            onRestore={restoreSnapshot}
          />
        )}
      </DialogContent>

    </Dialog>
  );
}
