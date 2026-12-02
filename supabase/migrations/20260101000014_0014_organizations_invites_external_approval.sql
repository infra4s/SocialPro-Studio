CREATE UNIQUE INDEX IF NOT EXISTS workspace_members_one_org_per_user ON public.workspace_members(user_id);

CREATE TABLE public.workspace_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email text NOT NULL,
  role public.member_role NOT NULL DEFAULT 'viewer',
  token_hash text NOT NULL UNIQUE,
  invited_by uuid NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.workspace_invitations TO authenticated;
GRANT ALL ON public.workspace_invitations TO service_role;
ALTER TABLE public.workspace_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "invitations admin read" ON public.workspace_invitations FOR SELECT TO authenticated
  USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin'));

CREATE TABLE public.client_approval_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.client_approval_links TO authenticated;
GRANT ALL ON public.client_approval_links TO service_role;
ALTER TABLE public.client_approval_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approval links member read" ON public.client_approval_links FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()));

ALTER TABLE public.post_comments ADD COLUMN IF NOT EXISTS is_external boolean NOT NULL DEFAULT false;

COMMENT ON TABLE public.account_approvals IS 'DEPRECATED: signup no longer requires approval; replaced by organizations and invitations';

CREATE OR REPLACE FUNCTION public.is_approved(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT _user_id IS NOT NULL $$;

CREATE OR REPLACE FUNCTION public.bootstrap_workspace(_name text DEFAULT NULL, _email text DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _ws uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.profiles (id, name, email)
  VALUES (_uid, COALESCE(_name, split_part(COALESCE(_email,''), '@', 1)), _email)
  ON CONFLICT (id) DO UPDATE SET name = COALESCE(public.profiles.name, EXCLUDED.name), email = COALESCE(public.profiles.email, EXCLUDED.email);
  SELECT m.workspace_id INTO _ws FROM public.workspace_members m WHERE m.user_id = _uid LIMIT 1;
  RETURN _ws;
END; $$;

CREATE OR REPLACE FUNCTION public.create_organization(_name text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _ws uuid; _email text; _uname text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF length(trim(COALESCE(_name,''))) < 2 OR length(_name) > 80 THEN RAISE EXCEPTION 'Informe um nome de organização válido.'; END IF;
  IF EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = _uid) THEN RAISE EXCEPTION 'Você já faz parte de uma organização.'; END IF;
  SELECT u.email, COALESCE(u.raw_user_meta_data->>'name', split_part(u.email,'@',1)) INTO _email, _uname FROM auth.users u WHERE u.id = _uid;
  INSERT INTO public.workspaces (name, owner_id) VALUES (trim(_name), _uid) RETURNING id INTO _ws;
  INSERT INTO public.workspace_members (workspace_id, user_id, email, name, role) VALUES (_ws, _uid, _email, _uname, 'admin');
  RETURN _ws;
END; $$;

CREATE OR REPLACE FUNCTION public.create_invitation(_email text, _role public.member_role, _token_hash text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _ws uuid; _id uuid; _e text := lower(trim(_email));
BEGIN
  SELECT workspace_id INTO _ws FROM public.workspace_members WHERE user_id = _uid;
  IF _ws IS NULL OR NOT public.has_workspace_role(_ws, _uid, 'admin') THEN RAISE EXCEPTION 'Somente administradores podem convidar usuários.'; END IF;
  IF _e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'E-mail inválido.'; END IF;
  IF EXISTS (SELECT 1 FROM public.workspace_members WHERE lower(email) = _e) THEN RAISE EXCEPTION 'Este e-mail já faz parte de uma organização.'; END IF;
  UPDATE public.workspace_invitations SET revoked_at = now() WHERE workspace_id = _ws AND lower(email) = _e AND accepted_at IS NULL AND revoked_at IS NULL;
  INSERT INTO public.workspace_invitations (workspace_id, email, role, token_hash, invited_by) VALUES (_ws, _e, _role, _token_hash, _uid) RETURNING id INTO _id;
  RETURN _id;
END; $$;

CREATE OR REPLACE FUNCTION public.revoke_invitation(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _ws uuid;
BEGIN
  SELECT workspace_id INTO _ws FROM public.workspace_invitations WHERE id = _id;
  IF _ws IS NULL OR NOT public.has_workspace_role(_ws, auth.uid(), 'admin') THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  UPDATE public.workspace_invitations SET revoked_at = now() WHERE id = _id AND accepted_at IS NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.accept_invitation(_token text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _inv public.workspace_invitations; _email text; _uname text; _wsname text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _inv FROM public.workspace_invitations WHERE token_hash = encode(sha256(convert_to(_token, 'UTF8')), 'hex');
  IF _inv.id IS NULL OR _inv.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Convite inválido ou cancelado.'; END IF;
  SELECT name INTO _wsname FROM public.workspaces WHERE id = _inv.workspace_id;
  IF _inv.accepted_at IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = _uid AND workspace_id = _inv.workspace_id) THEN RETURN _wsname; END IF;
    RAISE EXCEPTION 'Este convite já foi utilizado.';
  END IF;
  IF _inv.expires_at < now() THEN RAISE EXCEPTION 'Este convite expirou. Peça um novo ao administrador.'; END IF;
  SELECT u.email, COALESCE(u.raw_user_meta_data->>'name', split_part(u.email,'@',1)) INTO _email, _uname FROM auth.users u WHERE u.id = _uid;
  IF lower(_email) <> lower(_inv.email) THEN RAISE EXCEPTION 'Este convite foi enviado para outro e-mail.'; END IF;
  IF EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = _uid) THEN RAISE EXCEPTION 'Você já faz parte de uma organização.'; END IF;
  INSERT INTO public.workspace_members (workspace_id, user_id, email, name, role) VALUES (_inv.workspace_id, _uid, _email, _uname, _inv.role);
  UPDATE public.workspace_invitations SET accepted_at = now() WHERE id = _inv.id;
  RETURN _wsname;
END; $$;

CREATE OR REPLACE FUNCTION public.create_approval_link(_client_id uuid, _token_hash text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _ws uuid; _uid uuid := auth.uid();
BEGIN
  SELECT workspace_id INTO _ws FROM public.clients WHERE id = _client_id;
  IF _ws IS NULL OR NOT (public.has_workspace_role(_ws, _uid, 'admin') OR public.has_workspace_role(_ws, _uid, 'editor')) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  UPDATE public.client_approval_links SET revoked_at = now() WHERE client_id = _client_id AND revoked_at IS NULL;
  INSERT INTO public.client_approval_links (client_id, workspace_id, token_hash, created_by) VALUES (_client_id, _ws, _token_hash, _uid);
END; $$;

CREATE OR REPLACE FUNCTION public.revoke_approval_link(_client_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _ws uuid; _uid uuid := auth.uid();
BEGIN
  SELECT workspace_id INTO _ws FROM public.clients WHERE id = _client_id;
  IF _ws IS NULL OR NOT (public.has_workspace_role(_ws, _uid, 'admin') OR public.has_workspace_role(_ws, _uid, 'editor')) THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  UPDATE public.client_approval_links SET revoked_at = now() WHERE client_id = _client_id AND revoked_at IS NULL;
END; $$;

REVOKE EXECUTE ON FUNCTION public.create_organization(text), public.create_invitation(text, public.member_role, text), public.revoke_invitation(uuid), public.accept_invitation(text), public.create_approval_link(uuid, text), public.revoke_approval_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization(text), public.create_invitation(text, public.member_role, text), public.revoke_invitation(uuid), public.accept_invitation(text), public.create_approval_link(uuid, text), public.revoke_approval_link(uuid) TO authenticated;