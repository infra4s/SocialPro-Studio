import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { requestAccess } from "@/lib/api";

export type ApprovalState = { status: "pending" | "approved" | "rejected"; isAdmin: boolean; suspended: boolean };

export async function fetchApproval(): Promise<ApprovalState | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  return requestAccess();
}

export function useApproval() {
  return useQuery({ queryKey: ["approval"], queryFn: fetchApproval, staleTime: 60_000 });
}

export const APPROVAL_MESSAGE = {
  pending: "Seu cadastro está aguardando aprovação.",
  rejected: "Seu cadastro não foi aprovado.",
  suspended: "Seu acesso está suspenso. Fale com um administrador ou gestor da equipe.",
} as const;
