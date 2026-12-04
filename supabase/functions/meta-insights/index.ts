// meta-insights: métricas de uma conta em um período e no período anterior de mesmo tamanho
// (instagram_business_manage_insights). Somente leitura: não grava nada.
import { z } from "npm:zod@3";
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";
import { graphBase } from "../_shared/meta.ts";

const DAY = 86_400;
const MAX_DAYS = 30; // limite da Graph API para since/until em métricas da conta
const TZ_OFFSET = 3 * 3600; // America/Sao_Paulo (UTC-3, sem horário de verão)

const Input = z.object({
  accountId: z.string().uuid(),
  // Datas locais (YYYY-MM-DD), inclusivas.
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const dayStart = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000) + TZ_OFFSET;

type Totals = { reach: number | null; interactions: number | null };

async function totals(base: string, ig: string, token: string, since: number, until: number): Promise<Totals> {
  const r = await fetch(
    `${base}/${ig}/insights?metric=reach,total_interactions&period=day&metric_type=total_value&since=${since}&until=${until}&access_token=${encodeURIComponent(token)}`,
  );
  const j = (await r.json().catch(() => ({}))) as {
    data?: { name: string; total_value?: { value?: number } }[];
    error?: { message?: string };
  };
  if (!r.ok || !j.data) {
    console.warn("[meta-insights] totals:", j.error?.message ?? r.status);
    return { reach: null, interactions: null };
  }
  const get = (n: string) => {
    const v = j.data!.find((m) => m.name === n)?.total_value?.value;
    return typeof v === "number" ? v : null;
  };
  return { reach: get("reach"), interactions: get("total_interactions") };
}

/** Novos seguidores no período (a Meta só guarda os últimos 30 dias e exige 100+ seguidores). */
async function newFollowers(base: string, ig: string, token: string, since: number, until: number) {
  const now = Math.floor(Date.now() / 1000);
  if (since < now - 30 * DAY) return null;
  const r = await fetch(
    `${base}/${ig}/insights?metric=follower_count&period=day&since=${since}&until=${until}&access_token=${encodeURIComponent(token)}`,
  );
  const j = (await r.json().catch(() => ({}))) as {
    data?: { name: string; values?: { value?: number }[] }[];
    error?: { message?: string };
  };
  const values = j.data?.find((m) => m.name === "follower_count")?.values;
  if (!r.ok || !values) {
    console.warn("[meta-insights] follower_count:", j.error?.message ?? r.status);
    return null;
  }
  return values.reduce((s, v) => s + (typeof v.value === "number" ? v.value : 0), 0);
}

/** Total de seguidores no último registro diário até a data (inclusive). */
// deno-lint-ignore no-explicit-any
async function followersAt(admin: any, accountId: string, day: string): Promise<number | null> {
  const { data } = await admin
    .from("instagram_followers_daily")
    .select("followers_count")
    .eq("account_id", accountId)
    .lte("day", day)
    .order("day", { ascending: false })
    .limit(1)
    .maybeSingle();
  return typeof data?.followers_count === "number" ? data.followers_count : null;
}

const isoDay = (unix: number) => new Date((unix - TZ_OFFSET) * 1000).toISOString().slice(0, 10);

serve(async (req) => {
  const { supabase, admin } = await requireUser(req);
  const data = Input.parse(await readBody(req));

  // Leitura com o cliente do usuário: a RLS garante que ele pode ver a conta.
  const { data: acc } = await supabase
    .from("instagram_accounts")
    .select("id, instagram_user_id, auth_provider, followers_count")
    .eq("id", data.accountId)
    .maybeSingle();
  if (!acc?.instagram_user_id) throw new Error("Conta não encontrada.");

  const now = Math.floor(Date.now() / 1000);
  const since = dayStart(data.start);
  const until = Math.min(dayStart(data.end) + DAY, now);
  if (!(since < until)) throw new Error("Período inválido.");
  if (until - since > MAX_DAYS * DAY) throw new Error(`O período pode ter no máximo ${MAX_DAYS} dias.`);
  const len = dayStart(data.end) + DAY - since;
  const prevSince = since - len;
  const prevUntil = since;

  const { data: secret } = await admin
    .from("instagram_account_secrets")
    .select("access_token")
    .eq("account_id", acc.id)
    .maybeSingle();
  if (!secret?.access_token) throw new Error("Conta sem autorização. Use Reconectar em Contas.");

  const base = graphBase(acc.auth_provider);
  const ig = acc.instagram_user_id as string;
  const token = secret.access_token as string;
  const [cur, prev, gained, prevGained, atEnd, atPrevEnd] = await Promise.all([
    totals(base, ig, token, since, until),
    totals(base, ig, token, prevSince, prevUntil),
    newFollowers(base, ig, token, since, until),
    newFollowers(base, ig, token, prevSince, prevUntil),
    followersAt(admin, acc.id, data.end),
    followersAt(admin, acc.id, isoDay(prevUntil - DAY)),
  ]);

  return {
    followers: { total: acc.followers_count, atEnd, atPrevEnd, gained, prevGained },
    reach: { value: cur.reach, prev: prev.reach },
    interactions: { value: cur.interactions, prev: prev.interactions },
    range: {
      since: new Date(since * 1000).toISOString(),
      until: new Date(until * 1000).toISOString(),
      prevSince: new Date(prevSince * 1000).toISOString(),
      prevUntil: new Date(prevUntil * 1000).toISOString(),
    },
  };
});
