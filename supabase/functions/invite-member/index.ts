// invite-member: (admin) cria convite (só o hash é gravado) e envia o link por e-mail via Resend.
// Sem RESEND_API_KEY, devolve o link (inviteUrl) para ser copiado e enviado manualmente.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { appUrl, generateToken, ROLE_LABEL, sha256Hex } from "../_shared/tokens.ts";
import { invitationEmail, sendEmail } from "../_shared/email.ts";

const Input = z.object({
  email: z.string().trim().email().max(255),
  role: z.enum(["admin", "editor", "viewer"]),
});

serve(async (req) => {
  const { userId, supabase } = await requireUser(req);
  const data = Input.parse(await readBody(req));

  const token = generateToken();
  // A RPC valida (com auth.uid()) que quem chama é admin do workspace.
  const { data: inviteId, error } = await supabase.rpc("create_invitation", {
    _email: data.email,
    _role: data.role,
    _token_hash: await sha256Hex(token),
  });
  if (error) throw new Error(error.message);

  const { data: member } = await supabase
    .from("workspace_members")
    .select("name, workspace_id, workspaces(name)")
    .eq("user_id", userId)
    .maybeSingle();
  const organization = (member?.workspaces as { name?: string } | null)?.name ?? "sua organização";

  const url = `${appUrl()}/convite/${token}`;
  // Sem Resend configurado (ou se o envio falhar), devolve o link para o admin repassar.
  // Só quem acabou de criar o convite (admin, validado pela RPC) recebe o link.
  if (!Deno.env.get("RESEND_API_KEY")) return { emailed: false, inviteUrl: url };

  try {
    const mail = invitationEmail({
      organization,
      role: ROLE_LABEL[data.role] ?? data.role,
      inviter: member?.name ?? "Um administrador",
      url,
    });
    const res = await sendEmail({ to: data.email.toLowerCase(), ...mail, idempotencyKey: `invitation-${inviteId}` });
    return res.sent ? { emailed: true } : { emailed: false, inviteUrl: url };
  } catch (e) {
    console.error("[invite-member] email", (e as Error).message);
    return { emailed: false, inviteUrl: url };
  }
});
