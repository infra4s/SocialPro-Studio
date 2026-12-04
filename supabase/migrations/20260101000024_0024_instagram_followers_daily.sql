-- Histórico diário do total de seguidores de cada conta (um registro por conta e dia de Brasília).
-- A Meta não informa o total de seguidores em datas passadas; o Analytics compara com este histórico.
CREATE TABLE IF NOT EXISTS public.instagram_followers_daily (
  account_id uuid NOT NULL REFERENCES public.instagram_accounts(id) ON DELETE CASCADE,
  day date NOT NULL,
  followers_count integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, day)
);

ALTER TABLE public.instagram_followers_daily ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.instagram_followers_daily TO authenticated;

-- Só lê quem enxerga a conta (a RLS de instagram_accounts vale dentro da subconsulta).
-- Gravação apenas pelo servidor (service role).
CREATE POLICY "followers daily read" ON public.instagram_followers_daily FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.instagram_accounts a WHERE a.id = account_id));

-- Primeiro registro: o total já sincronizado de cada conta.
INSERT INTO public.instagram_followers_daily (account_id, day, followers_count)
SELECT id, (now() AT TIME ZONE 'America/Sao_Paulo')::date, followers_count
FROM public.instagram_accounts
WHERE followers_count IS NOT NULL
ON CONFLICT (account_id, day) DO NOTHING;
