// Chamadas às Supabase Edge Functions (substituem as antigas server functions do TanStack Start).
import { supabase } from "@/integrations/supabase/client";

/** Invoca uma Edge Function e lança Error com a mensagem { error } devolvida pela função. */
export async function invokeEdge<T>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const j = (await ctx.clone().json()) as { error?: string };
        if (j?.error) message = j.error;
      } catch {
        /* corpo não-JSON: mantém a mensagem padrão */
      }
    }
    throw new Error(message);
  }
  return data as T;
}

// ---------- Meta / Instagram ----------
export type PlaceResult = { id: string; name: string; address?: string };

export type PendingAccount = {
  instagram_user_id: string;
  username: string;
  name: string | null;
  profile_picture: string | null;
  facebook_page_id: string | null;
  facebook_page_name: string | null;
  status: string;
  note: string | null;
};

export const metaAuth = (body: {
  workspaceId: string;
  clientId: string;
  origin?: string;
  provider?: "instagram" | "facebook";
}) =>
  invokeEdge<{ url: string | null; error: string | null; redirectTo: string | null }>(
    "meta-auth",
    body,
  );

export const metaDisconnect = (body: { accountId: string }) =>
  invokeEdge<{ ok: boolean }>("meta-disconnect", body);

export const metaDeleteAccount = (body: { accountId: string }) =>
  invokeEdge<{ ok: boolean; unscheduled: number }>("meta-delete-account", body);

export const metaSync = (body: { accountId: string }) =>
  invokeEdge<{ ok: boolean; message: string }>("meta-sync", body);

export type InsightsPeriod = {
  followers: {
    total: number | null;
    /** Total no último registro diário até o fim do período e do período anterior. */
    atEnd: number | null;
    atPrevEnd: number | null;
    gained: number | null;
    prevGained: number | null;
  };
  reach: { value: number | null; prev: number | null };
  interactions: { value: number | null; prev: number | null };
  range: { since: string; until: string; prevSince: string; prevUntil: string };
};

export const metaInsights = (body: { accountId: string; start: string; end: string }) =>
  invokeEdge<InsightsPeriod>("meta-insights", body);

export const metaPublish = (body: { postId: string }) =>
  invokeEdge<{ id: string; status: "published" | "failed"; message?: string }>(
    "meta-publish",
    body,
  );

export const metaPendingList = (body: { nonce: string }) =>
  invokeEdge<{ clientName: string | null; accounts: PendingAccount[] }>("meta-pending-list", body);

export const metaConfirmConnect = (body: { nonce: string; igUserIds: string[] }) =>
  invokeEdge<{ linked: number; skipped: string[] }>("meta-confirm-connect", body);

export const searchPlaces = (body: { accountId: string; query: string }) =>
  invokeEdge<{ places: PlaceResult[]; notice?: string }>("search-places", body);

// ---------- Organização / convites / aprovação externa ----------
export const inviteMember = (body: { email: string; role: "admin" | "editor" | "viewer" }) =>
  invokeEdge<{ emailed: boolean; inviteUrl?: string }>("invite-member", body);

export type InvitationInfo =
  | { ok: false; reason: string }
  | { ok: true; email: string; role: string; organization: string; accepted: boolean };

export const getInvitation = (body: { token: string }) =>
  invokeEdge<InvitationInfo>("get-invitation", body);

export const createApprovalLink = (body: { clientId: string }) =>
  invokeEdge<{ url: string }>("create-approval-link", body);

export type ExternalPost = {
  id: string;
  caption: string | null;
  hashtags: string | null;
  postType: string;
  scheduledAt: string | null;
  timezone: string;
  location: string | null;
  facebook: boolean | null;
  status: "pending" | "approved" | "changes_requested";
  account: { username: string; name: string | null; picture: string | null };
  media: Array<{ url: string | null; type: string }>;
};

export type ExternalApproval =
  { ok: false } | { ok: true; clientName: string; logo: string | null; posts: ExternalPost[] };

export const getExternalApproval = (body: { token: string }) =>
  invokeEdge<ExternalApproval>("get-external-approval", body);

export const decideExternal = (body: {
  token: string;
  postId: string;
  decision: "approved" | "changes_requested";
  comment?: string;
}) => invokeEdge<{ ok: boolean }>("decide-external", body);

// ---------- Acesso ----------
export const requestAccess = () =>
  invokeEdge<{ status: "approved"; isAdmin: boolean; suspended: boolean }>("request-access");

export type GoogleCalendarStatus = {
  configured: boolean;
  redirectUri: string | null;
  connection: {
    google_email: string | null;
    calendar_name: string | null;
    status: "connected" | "error";
    last_error: string | null;
    last_sync_at: string | null;
    connected_at: string;
    events: number;
  } | null;
};

export const googleAuth = (body: { workspaceId: string; origin?: string }) =>
  invokeEdge<{ url: string | null; error: string | null; redirectTo: string | null }>("google-auth", body);

export const googleCalendarStatus = (body: { workspaceId: string }) =>
  invokeEdge<GoogleCalendarStatus>("google-calendar", { ...body, action: "status" });

export const googleCalendarSync = (body: { workspaceId: string }) =>
  invokeEdge<{ ok: boolean; error?: string; created?: number; updated?: number; deleted?: number; failed?: number }>(
    "google-calendar",
    { ...body, action: "sync" },
  );

export const googleCalendarDisconnect = (body: { workspaceId: string }) =>
  invokeEdge<{ ok: boolean }>("google-calendar", { ...body, action: "disconnect" });
