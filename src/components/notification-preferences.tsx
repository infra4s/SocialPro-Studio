import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type PrefKey =
  | "submission"
  | "approval"
  | "change_request"
  | "published"
  | "failed";

const EVENTS: { key: PrefKey; label: string; description: string }[] = [
  {
    key: "submission",
    label: "Publicação enviada para revisão",
    description: "Avisa os revisores quando alguém pede aprovação.",
  },
  {
    key: "approval",
    label: "Publicação aprovada",
    description: "Avisa o autor quando a revisão é aprovada.",
  },
  {
    key: "change_request",
    label: "Alterações solicitadas",
    description: "Avisa o autor quando o revisor pede ajustes.",
  },
  {
    key: "published",
    label: "Publicação publicada",
    description: "Avisa quando a publicação foi ao ar no Instagram.",
  },
  {
    key: "failed",
    label: "Falha na publicação",
    description: "Avisa quando a publicação não pôde ser enviada.",
  },
];

type Prefs = Record<string, boolean>;

const DEFAULTS: Prefs = EVENTS.reduce<Prefs>((acc, e) => {
  acc[`inapp_${e.key}`] = true;
  acc[`email_${e.key}`] = false;
  return acc;
}, {});

export function NotificationPreferences() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);

  const { data } = useQuery({
    queryKey: ["notification-preferences", ws?.userId],
    enabled: !!ws?.userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", ws!.userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!data) return;
    const next: Prefs = { ...DEFAULTS };
    for (const key of Object.keys(next)) {
      const value = (data as Record<string, unknown>)[key];
      if (typeof value === "boolean") next[key] = value;
    }
    setPrefs(next);
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!ws) throw new Error("Sessão indisponível");
      const { error } = await supabase
        .from("notification_preferences")
        .upsert({ user_id: ws.userId, ...prefs, updated_at: new Date().toISOString() } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification-preferences", ws?.userId] });
      toast.success("Preferências de notificação salvas");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function toggle(key: string, value: boolean) {
    setPrefs((p) => ({ ...p, [key]: value }));
  }

  return (
    <div className="space-y-5">
      <div className="hidden grid-cols-[1fr_auto_auto] items-center gap-6 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
        <span>Evento</span>
        <span className="flex w-16 items-center justify-center gap-1">
          <Bell className="h-3.5 w-3.5" /> App
        </span>
        <span className="flex w-16 items-center justify-center gap-1">
          <Mail className="h-3.5 w-3.5" /> E-mail
        </span>
      </div>

      <div className="space-y-4">
        {EVENTS.map((event) => (
          <div
            key={event.key}
            className="grid grid-cols-1 gap-3 border-b border-border/60 pb-4 last:border-0 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium">{event.label}</p>
              <p className="text-xs text-muted-foreground">{event.description}</p>
            </div>
            <div className="flex items-center gap-2 sm:w-16 sm:justify-center">
              <Switch
                checked={prefs[`inapp_${event.key}`] ?? true}
                onCheckedChange={(v) => toggle(`inapp_${event.key}`, v)}
              />
              <span className="text-xs text-muted-foreground sm:hidden">No app</span>
            </div>
            <div className="flex items-center gap-2 sm:w-16 sm:justify-center">
              <Switch
                checked={prefs[`email_${event.key}`] ?? false}
                onCheckedChange={(v) => toggle(`email_${event.key}`, v)}
              />
              <span className="text-xs text-muted-foreground sm:hidden">E-mail</span>
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        O envio por e-mail só começa depois que um domínio de envio próprio for configurado para o app.
      </p>

      <Button onClick={() => save.mutate()} disabled={save.isPending}>
        Salvar preferências
      </Button>
    </div>
  );
}
