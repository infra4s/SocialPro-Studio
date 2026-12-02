// create-approval-link: (admin/gestor) gera um novo link de aprovação externa do cliente (revoga os anteriores).
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { appUrl, generateToken, sha256Hex } from "../_shared/tokens.ts";

serve(async (req) => {
  const { supabase } = await requireUser(req);
  const data = z.object({ clientId: z.string().uuid() }).parse(await readBody(req));
  const token = generateToken();
  const { error } = await supabase.rpc("create_approval_link", {
    _client_id: data.clientId,
    _token_hash: await sha256Hex(token),
  });
  if (error) throw new Error(error.message);
  return { url: `${appUrl()}/aprovacao/${token}` };
});
