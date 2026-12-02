// Envio de e-mail transacional via API REST do Resend (substitui @lovable.dev/email-js).
import { env } from "./supabase.ts";

const DEFAULT_FROM = "4Scale Social <noreply@socialpro.4scale.com.br>";

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}): Promise<{ sent: boolean }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env("RESEND_API_KEY")}`,
    "Content-Type": "application/json",
  };
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: Deno.env.get("EMAIL_FROM") ?? DEFAULT_FROM,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    }),
  });
  if (!res.ok) {
    console.error("[resend]", res.status, await res.text().catch(() => ""));
    return { sent: false };
  }
  return { sent: true };
}

export function invitationEmail(d: { organization: string; role: string; inviter: string; url: string }) {
  const subject = `Convite para ${d.organization} — 4Scale Social`;
  const html = `<!doctype html><html lang="pt-BR"><body style="background:#ffffff;font-family:Arial,sans-serif;color:#202124">
<div style="padding:32px 24px;max-width:560px">
<p style="font-weight:700">4Scale Social</p>
<h1 style="font-size:22px">Convite para ${esc(d.organization)}</h1>
<p>${esc(d.inviter)} convidou você para fazer parte da organização <strong>${esc(d.organization)}</strong> como <strong>${esc(d.role)}</strong>.</p>
<p>O convite vale por 7 dias.</p>
<p><a href="${esc(d.url)}" style="display:inline-block;background:#E9855A;color:#171719;padding:14px 20px;border-radius:6px;font-weight:700;text-decoration:none">Aceitar convite</a></p>
<p style="font-size:12px;color:#6b6b6b">Se você não esperava este convite, ignore este e-mail.</p>
</div></body></html>`;
  const text = `${d.inviter} convidou você para a organização ${d.organization} como ${d.role}.\nO convite vale por 7 dias.\nAceitar convite: ${d.url}\n\nSe você não esperava este convite, ignore este e-mail.`;
  return { subject, html, text };
}
