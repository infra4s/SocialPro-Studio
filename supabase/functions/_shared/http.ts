// Utilitários HTTP comuns às Edge Functions (CORS, JSON e tratamento de erro).
export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (req.method === "GET") return Object.fromEntries(new URL(req.url).searchParams);
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Envolve o handler: responde ao preflight, serializa o retorno e converte erros em { error }. */
export function serve(handler: (req: Request) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
      const result = await handler(req);
      return result instanceof Response ? result : json(result ?? {});
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      if (e && typeof e === "object" && (e as { name?: string }).name === "ZodError") {
        return json({ error: "Dados inválidos." }, 400);
      }
      console.error(e);
      return json({ error: (e as Error)?.message ?? "Erro inesperado." }, 400);
    }
  });
}
