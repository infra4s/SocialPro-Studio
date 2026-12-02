CREATE OR REPLACE FUNCTION public.is_workspace_member(_workspace_id uuid, _user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.is_approved(_user_id) AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = _user_id AND m.status = 'active'); $$;

CREATE OR REPLACE FUNCTION public.has_workspace_role(_workspace_id uuid, _user_id uuid, _role member_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.is_approved(_user_id) AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = _user_id AND m.role = _role AND m.status = 'active'); $$;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.has_role(_user_id, 'admin') OR (public.is_approved(_user_id) AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.user_id = _user_id AND m.role = 'admin' AND m.status = 'active')); $$;

-- New approved users join the single team as Social Media (viewer)
CREATE OR REPLACE FUNCTION public.bootstrap_workspace(_name text DEFAULT NULL::text, _email text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _ws uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT public.is_approved(_uid) THEN RAISE EXCEPTION 'account not approved'; END IF;
  INSERT INTO public.profiles (id, name, email)
  VALUES (_uid, COALESCE(_name, split_part(COALESCE(_email,''), '@', 1)), _email)
  ON CONFLICT (id) DO UPDATE SET name = COALESCE(public.profiles.name, EXCLUDED.name), email = COALESCE(public.profiles.email, EXCLUDED.email);
  SELECT m.workspace_id INTO _ws FROM public.workspace_members m WHERE m.user_id = _uid ORDER BY m.created_at LIMIT 1;
  IF _ws IS NOT NULL THEN RETURN _ws; END IF;
  SELECT id INTO _ws FROM public.workspaces ORDER BY (name = '4Scale') DESC, created_at LIMIT 1;
  IF _ws IS NULL THEN
    INSERT INTO public.workspaces (name, owner_id) VALUES ('4Scale', _uid) RETURNING id INTO _ws;
    INSERT INTO public.workspace_members (workspace_id, user_id, email, name, role) VALUES (_ws, _uid, _email, _name, 'admin');
  ELSE
    INSERT INTO public.workspace_members (workspace_id, user_id, email, name, role) VALUES (_ws, _uid, _email, _name, 'viewer');
  END IF;
  RETURN _ws;
END; $$;

CREATE OR REPLACE FUNCTION public.review_account(_user_id uuid, _status account_status)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL OR NOT public.is_platform_admin(_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'invalid status'; END IF;
  IF _user_id = _uid THEN RAISE EXCEPTION 'Você não pode revisar sua própria conta.'; END IF;
  UPDATE public.account_approvals SET status = _status, reviewed_at = now(), reviewed_by = _uid,
    reviewed_by_email = (SELECT email FROM auth.users WHERE id = _uid)
  WHERE user_id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'user not found'; END IF;
END; $$;

-- Role changes: Administrador only
CREATE OR REPLACE FUNCTION public.set_member_role(_member_id uuid, _role member_role)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _m public.workspace_members;
BEGIN
  SELECT * INTO _m FROM public.workspace_members WHERE id = _member_id;
  IF _m.id IS NULL THEN RAISE EXCEPTION 'Usuário não encontrado.'; END IF;
  IF NOT public.has_workspace_role(_m.workspace_id, auth.uid(), 'admin') THEN RAISE EXCEPTION 'Somente administradores podem alterar funções.'; END IF;
  IF _m.role = 'admin' AND _role <> 'admin' AND (SELECT count(*) FROM public.workspace_members WHERE workspace_id = _m.workspace_id AND role = 'admin' AND status = 'active') <= 1 THEN
    RAISE EXCEPTION 'A equipe precisa de pelo menos um administrador ativo.';
  END IF;
  UPDATE public.workspace_members SET role = _role WHERE id = _member_id;
END; $$;

-- Suspend / reactivate: Administrador or Gestor; Gestor cannot act on administrators
CREATE OR REPLACE FUNCTION public.set_member_status(_member_id uuid, _status text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _m public.workspace_members; _uid uuid := auth.uid();
BEGIN
  IF _status NOT IN ('active','suspended') THEN RAISE EXCEPTION 'Status inválido.'; END IF;
  SELECT * INTO _m FROM public.workspace_members WHERE id = _member_id;
  IF _m.id IS NULL THEN RAISE EXCEPTION 'Usuário não encontrado.'; END IF;
  IF _m.user_id = _uid THEN RAISE EXCEPTION 'Você não pode suspender a si mesmo.'; END IF;
  IF public.has_workspace_role(_m.workspace_id, _uid, 'admin') THEN NULL;
  ELSIF public.has_workspace_role(_m.workspace_id, _uid, 'editor') THEN
    IF _m.role = 'admin' THEN RAISE EXCEPTION 'Gestores não podem suspender administradores.'; END IF;
  ELSE RAISE EXCEPTION 'Sem permissão para suspender usuários.'; END IF;
  UPDATE public.workspace_members SET status = _status WHERE id = _member_id;
END; $$;

-- Remove user from the team: Administrador only; blocks future access
CREATE OR REPLACE FUNCTION public.remove_member(_member_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _m public.workspace_members; _uid uuid := auth.uid();
BEGIN
  SELECT * INTO _m FROM public.workspace_members WHERE id = _member_id;
  IF _m.id IS NULL THEN RAISE EXCEPTION 'Usuário não encontrado.'; END IF;
  IF NOT public.has_workspace_role(_m.workspace_id, _uid, 'admin') THEN RAISE EXCEPTION 'Somente administradores podem excluir usuários.'; END IF;
  IF _m.user_id = _uid THEN RAISE EXCEPTION 'Você não pode excluir a si mesmo.'; END IF;
  DELETE FROM public.workspace_members WHERE id = _member_id;
  UPDATE public.account_approvals SET status = 'rejected', reviewed_at = now(), reviewed_by = _uid,
    reviewed_by_email = (SELECT email FROM auth.users WHERE id = _uid) WHERE user_id = _m.user_id;
END; $$;

REVOKE ALL ON FUNCTION public.set_member_role(uuid, member_role), public.set_member_status(uuid, text), public.remove_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid, member_role), public.set_member_status(uuid, text), public.remove_member(uuid), public.is_platform_admin(uuid) TO authenticated;

-- Membership changes only through the functions above
DROP POLICY IF EXISTS "self join owned workspace" ON public.workspace_members;
DROP POLICY IF EXISTS "admin manage members" ON public.workspace_members;
DROP POLICY IF EXISTS "admin delete members" ON public.workspace_members;

DROP POLICY IF EXISTS "admin approval read" ON public.account_approvals;
CREATE POLICY "admin approval read" ON public.account_approvals FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));

-- Gestor can add/remove Instagram accounts and clients
DROP POLICY IF EXISTS "ig delete" ON public.instagram_accounts;
CREATE POLICY "ig delete" ON public.instagram_accounts FOR DELETE TO authenticated USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'));
DROP POLICY IF EXISTS "clients delete" ON public.clients;
CREATE POLICY "clients delete" ON public.clients FOR DELETE TO authenticated USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'));