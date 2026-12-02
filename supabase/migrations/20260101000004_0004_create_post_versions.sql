CREATE TABLE public.post_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  author_name text,
  label text,
  caption text NOT NULL DEFAULT '',
  hashtags text,
  post_type public.post_type NOT NULL DEFAULT 'post',
  scheduled_at timestamptz,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  location_id text,
  location_name text,
  publish_to_facebook boolean NOT NULL DEFAULT false,
  media jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX post_versions_post_created_idx ON public.post_versions (post_id, created_at DESC);

GRANT SELECT, INSERT ON public.post_versions TO authenticated;
GRANT ALL ON public.post_versions TO service_role;

ALTER TABLE public.post_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "post versions read" ON public.post_versions
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()));

CREATE POLICY "post versions insert" ON public.post_versions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()) AND user_id = auth.uid());
