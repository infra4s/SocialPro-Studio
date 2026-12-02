import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type WorkspaceContext = {
  userId: string;
  email: string;
  name: string;
  role: string;
  workspaceId: string;
  workspaceName: string;
  timezone: string;
};

export function useWorkspace() {
  return useQuery<WorkspaceContext | null>({
    queryKey: ["workspace"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) return null;

      const name = (user.user_metadata?.["name"] as string | undefined) ?? user.email?.split("@")[0] ?? "Usuário";

      const { data: wsId, error } = await supabase.rpc("bootstrap_workspace", {
        _name: name,
        _email: user.email ?? "",
      });
      if (error) throw error;
      if (!wsId) return null; // no organization yet: the shell shows "Criar Organização"

      const [{ data: ws }, { data: member }] = await Promise.all([
        supabase.from("workspaces").select("*").eq("id", wsId as string).maybeSingle(),
        supabase
          .from("workspace_members")
          .select("role")
          .eq("workspace_id", wsId as string)
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      return {
        userId: user.id,
        email: user.email ?? "",
        name,
        role: member?.role ?? "admin",
        workspaceId: wsId as string,
        workspaceName: ws?.name ?? "Workspace",
        timezone: ws?.timezone ?? "America/Sao_Paulo",
      };
    },
  });
}
