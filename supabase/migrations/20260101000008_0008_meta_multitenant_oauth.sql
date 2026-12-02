CREATE TABLE public.meta_oauth_states (
  nonce text PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.meta_oauth_states TO service_role;
ALTER TABLE public.meta_oauth_states ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.meta_pending_connections (
  nonce text PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  user_token text NOT NULL,
  token_expires_at timestamptz,
  permissions text[] NOT NULL DEFAULT '{}',
  accounts jsonb NOT NULL DEFAULT '[]'::jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.meta_pending_connections TO service_role;
ALTER TABLE public.meta_pending_connections ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS instagram_accounts_ws_iguser_uniq
  ON public.instagram_accounts (workspace_id, instagram_user_id);
CREATE INDEX IF NOT EXISTS instagram_accounts_iguser_idx ON public.instagram_accounts (instagram_user_id);

DROP POLICY IF EXISTS "ig insert" ON public.instagram_accounts;
DROP POLICY IF EXISTS "ig update" ON public.instagram_accounts;
DROP POLICY IF EXISTS "ig delete" ON public.instagram_accounts;
CREATE POLICY "ig insert" ON public.instagram_accounts FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()) AND NOT public.has_workspace_role(workspace_id, auth.uid(), 'viewer'));
CREATE POLICY "ig update" ON public.instagram_accounts FOR UPDATE TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()) AND NOT public.has_workspace_role(workspace_id, auth.uid(), 'viewer'));
CREATE POLICY "ig delete" ON public.instagram_accounts FOR DELETE TO authenticated
  USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin'));