-- A mesma conta do Instagram pode ser conectada uma vez por tipo de login
-- (Login do Instagram e Login do Facebook), cada uma com o seu card e o seu token.
DROP INDEX IF EXISTS public.instagram_accounts_ws_iguser_uidx;
DROP INDEX IF EXISTS public.instagram_accounts_ws_iguser_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS instagram_accounts_ws_iguser_provider_uniq
  ON public.instagram_accounts (workspace_id, instagram_user_id, auth_provider)
  WHERE instagram_user_id IS NOT NULL;
