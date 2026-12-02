-- ENUMS
CREATE TYPE public.member_role AS ENUM ('admin','editor','viewer');
CREATE TYPE public.post_status AS ENUM ('draft','scheduled','processing','published','failed');
CREATE TYPE public.post_type AS ENUM ('post','carousel','reel','story');
CREATE TYPE public.connection_status AS ENUM ('connected','expired','disconnected','error');

-- PROFILES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  name text,
  email text,
  avatar_url text,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- WORKSPACES
CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.workspaces TO authenticated;
GRANT ALL ON public.workspaces TO service_role;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

-- MEMBERS
CREATE TABLE public.workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  email text,
  name text,
  role public.member_role NOT NULL DEFAULT 'editor',
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_members TO authenticated;
GRANT ALL ON public.workspace_members TO service_role;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;

-- HELPERS
CREATE OR REPLACE FUNCTION public.is_workspace_member(_workspace_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = _user_id);
$$;

CREATE OR REPLACE FUNCTION public.has_workspace_role(_workspace_id uuid, _user_id uuid, _role public.member_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = _user_id AND m.role = _role);
$$;

-- INSTAGRAM ACCOUNTS
CREATE TABLE public.instagram_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  instagram_user_id text,
  username text NOT NULL,
  name text,
  profile_picture text,
  token_expires_at timestamptz,
  connection_status public.connection_status NOT NULL DEFAULT 'connected',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.instagram_accounts TO authenticated;
GRANT ALL ON public.instagram_accounts TO service_role;
ALTER TABLE public.instagram_accounts ENABLE ROW LEVEL SECURITY;

-- TOKENS (server only, never exposed to the client)
CREATE TABLE public.instagram_account_secrets (
  account_id uuid PRIMARY KEY REFERENCES public.instagram_accounts(id) ON DELETE CASCADE,
  access_token text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.instagram_account_secrets TO service_role;
ALTER TABLE public.instagram_account_secrets ENABLE ROW LEVEL SECURITY;

-- POSTS
CREATE TABLE public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  instagram_account_id uuid REFERENCES public.instagram_accounts(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  caption text NOT NULL DEFAULT '',
  hashtags text,
  post_type public.post_type NOT NULL DEFAULT 'post',
  scheduled_at timestamptz,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  status public.post_status NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  instagram_media_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;
GRANT ALL ON public.posts TO service_role;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
CREATE INDEX posts_workspace_sched_idx ON public.posts (workspace_id, scheduled_at);

-- POST MEDIA
CREATE TABLE public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  media_url text NOT NULL,
  media_type text NOT NULL DEFAULT 'image',
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_media TO authenticated;
GRANT ALL ON public.post_media TO service_role;
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;

-- MEDIA LIBRARY
CREATE TABLE public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  name text NOT NULL,
  url text NOT NULL,
  storage_path text,
  media_type text NOT NULL DEFAULT 'image',
  size_bytes bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_assets TO authenticated;
GRANT ALL ON public.media_assets TO service_role;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;

-- POLICIES
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid());

CREATE POLICY "member workspaces read" ON public.workspaces FOR SELECT TO authenticated USING (public.is_workspace_member(id, auth.uid()));
CREATE POLICY "create workspace" ON public.workspaces FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "admin workspace update" ON public.workspaces FOR UPDATE TO authenticated USING (public.has_workspace_role(id, auth.uid(), 'admin'));

CREATE POLICY "members read" ON public.workspace_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "self join owned workspace" ON public.workspace_members FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() OR public.has_workspace_role(workspace_id, auth.uid(), 'admin'));
CREATE POLICY "admin manage members" ON public.workspace_members FOR UPDATE TO authenticated USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin'));
CREATE POLICY "admin delete members" ON public.workspace_members FOR DELETE TO authenticated USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin'));

CREATE POLICY "ig read" ON public.instagram_accounts FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "ig insert" ON public.instagram_accounts FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "ig update" ON public.instagram_accounts FOR UPDATE TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "ig delete" ON public.instagram_accounts FOR DELETE TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));

CREATE POLICY "posts read" ON public.posts FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "posts insert" ON public.posts FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()) AND user_id = auth.uid());
CREATE POLICY "posts update" ON public.posts FOR UPDATE TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "posts delete" ON public.posts FOR DELETE TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));

CREATE POLICY "post media read" ON public.post_media FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND public.is_workspace_member(p.workspace_id, auth.uid())));
CREATE POLICY "post media insert" ON public.post_media FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND public.is_workspace_member(p.workspace_id, auth.uid())));
CREATE POLICY "post media delete" ON public.post_media FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND public.is_workspace_member(p.workspace_id, auth.uid())));

CREATE POLICY "media read" ON public.media_assets FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "media insert" ON public.media_assets FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "media delete" ON public.media_assets FOR DELETE TO authenticated USING (public.is_workspace_member(workspace_id, auth.uid()));

-- BOOTSTRAP RPC: ensures profile + default workspace for the signed-in user
CREATE OR REPLACE FUNCTION public.bootstrap_workspace(_name text DEFAULT NULL, _email text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _ws uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  INSERT INTO public.profiles (id, name, email)
  VALUES (_uid, COALESCE(_name, split_part(COALESCE(_email,''), '@', 1)), _email)
  ON CONFLICT (id) DO UPDATE SET name = COALESCE(public.profiles.name, EXCLUDED.name), email = COALESCE(public.profiles.email, EXCLUDED.email);

  SELECT m.workspace_id INTO _ws FROM public.workspace_members m WHERE m.user_id = _uid ORDER BY m.created_at LIMIT 1;
  IF _ws IS NOT NULL THEN RETURN _ws; END IF;

  INSERT INTO public.workspaces (name, owner_id) VALUES (COALESCE(_name, 'Meu Workspace'), _uid) RETURNING id INTO _ws;
  INSERT INTO public.workspace_members (workspace_id, user_id, email, name, role)
  VALUES (_ws, _uid, _email, _name, 'admin');
  RETURN _ws;
END;
$$;
GRANT EXECUTE ON FUNCTION public.bootstrap_workspace(text, text) TO authenticated;

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER posts_touch BEFORE UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();