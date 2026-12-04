// Histórico diário de seguidores (tabela instagram_followers_daily).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/** Data de hoje em Brasília (YYYY-MM-DD). */
export const spToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Grava (ou substitui) o total de seguidores do dia. Falhas só são registradas no log. */
export async function recordFollowers(admin: SupabaseClient, accountId: string, followers: number) {
  const { error } = await admin
    .from("instagram_followers_daily")
    .upsert(
      { account_id: accountId, day: spToday(), followers_count: followers, recorded_at: new Date().toISOString() },
      { onConflict: "account_id,day" },
    );
  if (error) console.warn("[followers] snapshot:", error.message);
}
