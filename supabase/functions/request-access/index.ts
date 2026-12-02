// request-access: informa se o usuário é admin da plataforma e se está suspenso.
// (O cadastro não exige mais aprovação manual.)
import { serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";

serve(async (req) => {
  const { userId, supabase } = await requireUser(req);
  const { data: isAdmin, error } = await supabase.rpc("is_platform_admin", { _user_id: userId });
  if (error) throw new Error(error.message);
  const { data: member } = await supabase
    .from("workspace_members")
    .select("status")
    .eq("user_id", userId)
    .maybeSingle();
  return { status: "approved", isAdmin: Boolean(isAdmin), suspended: member?.status === "suspended" };
});
