import { supabase } from "@/integrations/supabase/client";

export type LogKind = "error" | "post" | "user" | "system";

export const LOG_KIND_LABEL: Record<LogKind, string> = {
  error: "Erro",
  post: "Publicação",
  user: "Usuário",
  system: "Sistema",
};

/**
 * Each history entry belongs to exactly one kind, which drives its left border colour:
 * error = red, publication = green, people = blue, everything else = orange.
 * Errors win over the entity they happened on, so a failed post is shown as an error.
 */
export function classifyLog(log: { level: string; entity: string }): LogKind {
  if (log.level === "error") return "error";
  if (log.entity === "Publicação") return "post";
  if (log.entity === "Membro da equipe" || log.entity === "Cadastro") return "user";
  return "system";
}

export async function fetchWorkspaceLogs(workspaceId: string | undefined, role: string | undefined) {
  if (!workspaceId || role !== "admin") return [];
  const { data, error } = await supabase
    .from("activity_logs")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return data ?? [];
}
