-- Métricas básicas da conta do Instagram (lidas pelo meta-sync com instagram_business_manage_insights).
-- Colunas de servidor: o trigger protect_account_connection já impede alteração pelo navegador.
ALTER TABLE public.instagram_accounts
  ADD COLUMN IF NOT EXISTS followers_count integer,
  ADD COLUMN IF NOT EXISTS media_count integer,
  ADD COLUMN IF NOT EXISTS insights jsonb,
  ADD COLUMN IF NOT EXISTS insights_updated_at timestamptz;
