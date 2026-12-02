CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  logo_url text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clients_workspace_idx ON public.clients(workspace_id, name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "clients read" ON public.clients FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "clients insert" ON public.clients FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()) AND NOT public.has_workspace_role(workspace_id, auth.uid(), 'viewer'));
CREATE POLICY "clients update" ON public.clients FOR UPDATE TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()) AND NOT public.has_workspace_role(workspace_id, auth.uid(), 'viewer'));
CREATE POLICY "clients delete" ON public.clients FOR DELETE TO authenticated USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin'));
CREATE TRIGGER clients_touch BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.instagram_accounts
  ADD COLUMN client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN permissions text[] NOT NULL DEFAULT '{}',
  ADD COLUMN connected_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN last_sync_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE public.instagram_accounts SET connected_at = created_at;
CREATE INDEX instagram_accounts_client_idx ON public.instagram_accounts(client_id);
CREATE UNIQUE INDEX instagram_accounts_ws_iguser_uidx ON public.instagram_accounts(workspace_id, instagram_user_id) WHERE instagram_user_id IS NOT NULL;
CREATE TRIGGER instagram_accounts_touch BEFORE UPDATE ON public.instagram_accounts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.instagram_account_secrets ADD COLUMN refresh_token text;

-- Contas existentes sem cliente recebem um cliente com o nome da própria conta
DO $$
DECLARE r record; _c uuid;
BEGIN
  FOR r IN SELECT id, workspace_id, COALESCE(name, username) AS n FROM public.instagram_accounts WHERE client_id IS NULL LOOP
    INSERT INTO public.clients (workspace_id, name) VALUES (r.workspace_id, r.n) RETURNING id INTO _c;
    UPDATE public.instagram_accounts SET client_id = _c WHERE id = r.id;
  END LOOP;
END $$;