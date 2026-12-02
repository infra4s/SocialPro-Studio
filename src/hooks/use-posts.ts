import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function usePosts(workspaceId?: string) {
  const { data: accounts = [], isSuccess: accountsReady } = useAccounts(workspaceId);
  const accountIds = accounts.map((a) => a.id).sort();
  return useQuery({
    queryKey: ["posts", workspaceId, accountIds],
    enabled: !!workspaceId && accountsReady,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!workspaceId) return [];
      const { data, error } = await supabase
        .from("posts")
        .select("*, instagram_accounts(id, username, name), post_media(media_url, media_type, position)")
        .eq("workspace_id", workspaceId)
        .or(accountIds.length ? `instagram_account_id.in.(${accountIds.join(",")}),instagram_account_id.is.null` : "instagram_account_id.is.null")
        .order("scheduled_at", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data.map((p) => ({
        ...p,
        media: [...(p.post_media ?? [])].sort((a, b) => a.position - b.position),
      }));
    },
  });
}

export type PostRow = NonNullable<ReturnType<typeof usePosts>["data"]>[number];

export function useAccounts(workspaceId?: string) {
  return useQuery({
    queryKey: ["accounts", workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!workspaceId) return [];
      const { data, error } = await supabase
        .from("instagram_accounts")
        .select("*, clients(id, name, logo_url)")
        .eq("workspace_id", workspaceId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

export type AccountRow = NonNullable<ReturnType<typeof useAccounts>["data"]>[number];

export function useClients(workspaceId?: string) {
  return useQuery({
    queryKey: ["clients", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      if (!workspaceId) return [];
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}
