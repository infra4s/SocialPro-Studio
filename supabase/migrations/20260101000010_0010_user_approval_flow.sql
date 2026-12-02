CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE TYPE public.account_status AS ENUM ('pending', 'approved', 'rejected');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own roles read" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE TABLE public.account_approvals (
  user_id uuid PRIMARY KEY,
  email text,
  name text,
  status public.account_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  reviewed_by_email text,
  notified_at timestamptz
);
GRANT SELECT ON public.account_approvals TO authenticated;
GRANT ALL ON public.account_approvals TO service_role;
ALTER TABLE public.account_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own approval read" ON public.account_approvals FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "admin approval read" ON public.account_approvals FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.is_approved(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.account_approvals WHERE user_id = _user_id AND status = 'approved')
$$;

-- Registers the caller as pending (never downgrades or upgrades an existing row)
CREATE OR REPLACE FUNCTION public.request_account_access()
RETURNS public.account_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _s public.account_status; _email text; _name text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT u.email, COALESCE(u.raw_user_meta_data->>'name', split_part(u.email,'@',1)) INTO _email, _name FROM auth.users u WHERE u.id = _uid;
  INSERT INTO public.account_approvals (user_id, email, name) VALUES (_uid, _email, _name) ON CONFLICT (user_id) DO NOTHING;
  SELECT status INTO _s FROM public.account_approvals WHERE user_id = _uid;
  RETURN _s;
END; $$;

-- Admin-only review
CREATE OR REPLACE FUNCTION public.review_account(_user_id uuid, _status public.account_status)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'invalid status'; END IF;
  UPDATE public.account_approvals SET status = _status, reviewed_at = now(), reviewed_by = _uid,
    reviewed_by_email = (SELECT email FROM auth.users WHERE id = _uid)
  WHERE user_id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'user not found'; END IF;
END; $$;

-- Existing users are approved
INSERT INTO public.account_approvals (user_id, email, name, status, reviewed_at)
SELECT u.id, u.email, COALESCE(u.raw_user_meta_data->>'name', split_part(u.email,'@',1)), 'approved', now() FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM auth.users WHERE lower(email) = 'carlos@4scale.com.br'
ON CONFLICT DO NOTHING;

-- Enforce approval in all workspace-scoped authorization
CREATE OR REPLACE FUNCTION public.is_workspace_member(_workspace_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_approved(_user_id) AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = _user_id);
$$;
CREATE OR REPLACE FUNCTION public.has_workspace_role(_workspace_id uuid, _user_id uuid, _role member_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_approved(_user_id) AND EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = _user_id AND m.role = _role);
$$;

CREATE POLICY "approved only" ON public.workspaces AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_approved(auth.uid())) WITH CHECK (public.is_approved(auth.uid()));
CREATE POLICY "approved only" ON public.workspace_members AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_approved(auth.uid())) WITH CHECK (public.is_approved(auth.uid()));

CREATE OR REPLACE FUNCTION public.bootstrap_workspace(_name text DEFAULT NULL::text, _email text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _ws uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT public.is_approved(_uid) THEN RAISE EXCEPTION 'account not approved'; END IF;
  INSERT INTO public.profiles (id, name, email)
  VALUES (_uid, COALESCE(_name, split_part(COALESCE(_email,''), '@', 1)), _email)
  ON CONFLICT (id) DO UPDATE SET name = COALESCE(public.profiles.name, EXCLUDED.name), email = COALESCE(public.profiles.email, EXCLUDED.email);
  SELECT m.workspace_id INTO _ws FROM public.workspace_members m WHERE m.workspace_id IS NOT NULL AND m.user_id = _uid ORDER BY m.created_at LIMIT 1;
  IF _ws IS NOT NULL THEN RETURN _ws; END IF;
  INSERT INTO public.workspaces (name, owner_id) VALUES (COALESCE(_name, 'Meu Workspace'), _uid) RETURNING id INTO _ws;
  INSERT INTO public.workspace_members (workspace_id, user_id, email, name, role) VALUES (_ws, _uid, _email, _name, 'admin');
  RETURN _ws;
END; $function$;