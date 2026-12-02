import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/hooks/use-workspace";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function NotificationsBell() {
  const { data: ws } = useWorkspace();
  const queryClient = useQueryClient();

  const { data: items = [] } = useQuery({
    queryKey: ["notifications", ws?.workspaceId, ws?.userId],
    enabled: !!ws?.userId && !!ws?.workspaceId,
    refetchInterval: 60_000,
    queryFn: async () => {
      if (!ws) return [];
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("workspace_id", ws.workspaceId)
        .eq("user_id", ws.userId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!ws?.userId) return;
    const channel = supabase
      .channel("notifications-" + ws.userId)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${ws.userId}` },
        () => queryClient.invalidateQueries({ queryKey: ["notifications", ws.workspaceId, ws.userId] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [ws?.userId, ws?.workspaceId, queryClient]);

  const unread = items.filter((n) => !n.read_at);

  const markAll = useMutation({
    mutationFn: async () => {
      if (!unread.length) return;
      if (!ws) throw new Error("Sua organização não está disponível.");
      const { data, error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("workspace_id", ws.workspaceId)
        .eq("user_id", ws.userId)
        .in(
          "id",
          unread.map((n) => n.id),
        )
        .select("id");
      if (error) throw error;
      if (data?.length !== unread.length) throw new Error("Não foi possível marcar todas as notificações como lidas.");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", ws?.workspaceId, ws?.userId] }),
    onError: () => toast.error("Não foi possível marcar as notificações como lidas."),
  });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" title="Notificações">
          <Bell className="h-4 w-4" />
          {unread.length > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {unread.length > 9 ? "9+" : unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-medium">Notificações</p>
          {unread.length > 0 && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
              <CheckCheck className="mr-1 h-3.5 w-3.5" /> Marcar lidas
            </Button>
          )}
        </div>
        <ScrollArea className="max-h-80">
          {items.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">Nenhuma notificação por aqui.</p>
          )}
          {items.map((n) => (
            <div
              key={n.id}
              className={cn(
                "border-b border-border/60 px-3 py-2.5 last:border-0",
                !n.read_at && "bg-primary/5",
              )}
            >
              <p className="text-sm leading-snug">{n.title}</p>
              {n.body && <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">{formatDateTime(n.created_at)}</p>
            </div>
          ))}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
