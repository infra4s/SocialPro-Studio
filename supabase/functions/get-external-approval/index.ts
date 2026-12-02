// get-external-approval: (público, por token) publicações do cliente do link no fluxo de aprovação.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { isTokenShape } from "../_shared/tokens.ts";
import { resolveLink } from "../_shared/approval-link.ts";

type Media = { media_url: string; media_type: string; position: number };

serve(async (req) => {
  const data = z.object({ token: z.string().refine(isTokenShape, "invalid token") }).parse(await readBody(req));
  const admin = adminClient();
  const link = await resolveLink(admin, data.token);
  if (!link) return { ok: false };

  const { data: posts } = await admin
    .from("posts")
    .select(
      "id, caption, hashtags, post_type, scheduled_at, timezone, location_name, publish_to_facebook, approval_status, instagram_accounts!inner(username, name, profile_picture, client_id), post_media(media_url, media_type, position)",
    )
    .eq("workspace_id", link.workspace_id)
    .eq("instagram_accounts.client_id", link.client_id)
    .in("approval_status", ["pending", "approved", "changes_requested"])
    .order("scheduled_at", { ascending: true, nullsFirst: false });

  const out = await Promise.all(
    (posts ?? []).map(async (p: Record<string, unknown>) => {
      const media = await Promise.all(
        [...((p.post_media as Media[]) ?? [])]
          .sort((a, b) => a.position - b.position)
          .map(async (m) => {
            if (/^https?:\/\//.test(m.media_url)) return { url: m.media_url, type: m.media_type };
            const { data: s } = await admin.storage.from("media").createSignedUrl(m.media_url, 60 * 60);
            return { url: s?.signedUrl ?? null, type: m.media_type };
          }),
      );
      const acc = p.instagram_accounts as { username: string; name: string | null; profile_picture: string | null };
      return {
        id: p.id,
        caption: p.caption,
        hashtags: p.hashtags,
        postType: p.post_type,
        scheduledAt: p.scheduled_at,
        timezone: p.timezone,
        location: p.location_name,
        facebook: p.publish_to_facebook,
        status: p.approval_status,
        account: { username: acc.username, name: acc.name, picture: acc.profile_picture },
        media,
      };
    }),
  );

  await admin.from("client_approval_links").update({ last_used_at: new Date().toISOString() }).eq("id", link.id);
  return { ok: true, clientName: link.clients?.name ?? "Cliente", logo: link.clients?.logo_url ?? null, posts: out };
});
