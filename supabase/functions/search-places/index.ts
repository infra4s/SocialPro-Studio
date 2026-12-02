// search-places: busca locais na base de lugares da Meta com o token da conta (nunca exposto ao frontend).
import { readBody, serve } from "../_shared/http.ts";
import { requireUser } from "../_shared/supabase.ts";

type PlaceResult = { id: string; name: string; address?: string };

serve(async (req): Promise<{ places: PlaceResult[]; notice?: string }> => {
  const { supabase, admin } = await requireUser(req);
  const body = await readBody(req);
  const accountId = typeof body.accountId === "string" ? body.accountId : "";
  const query = (typeof body.query === "string" ? body.query : "").trim().slice(0, 100);
  if (!accountId) throw new Error("Selecione a conta do Instagram.");
  if (query.length < 2) return { places: [] };

  // RLS garante que o usuário só enxerga contas do próprio workspace.
  const { data: account } = await supabase
    .from("instagram_accounts")
    .select("id, auth_provider")
    .eq("id", accountId)
    .maybeSingle();
  if (!account) return { places: [], notice: "Conta não encontrada neste workspace." };
  if (account.auth_provider === "instagram") {
    return { places: [], notice: "A busca de locais não está disponível para contas conectadas pelo login do Instagram." };
  }

  const { data: secret } = await admin
    .from("instagram_account_secrets")
    .select("access_token")
    .eq("account_id", accountId)
    .maybeSingle();
  if (!secret?.access_token) {
    return {
      places: [],
      notice: "A busca de locais do Instagram exige a conta autorizada na Meta. Conecte a conta em Contas para habilitar.",
    };
  }

  try {
    const url = new URL("https://graph.facebook.com/v21.0/search");
    url.searchParams.set("type", "place");
    url.searchParams.set("q", query);
    url.searchParams.set("fields", "id,name,location");
    url.searchParams.set("limit", "10");
    url.searchParams.set("access_token", secret.access_token);
    const res = await fetch(url.toString());
    const json = (await res.json()) as {
      data?: Array<{ id: string; name: string; location?: { city?: string; country?: string; street?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) return { places: [], notice: json.error?.message ?? "Falha ao buscar locais." };
    return {
      places: (json.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        address: [p.location?.street, p.location?.city, p.location?.country].filter(Boolean).join(", "),
      })),
    };
  } catch (e) {
    return { places: [], notice: (e as Error).message };
  }
});
