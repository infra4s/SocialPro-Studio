CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  actor_name text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_created_idx ON public.notifications (user_id, created_at DESC);

GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own notifications read" ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "own notifications update" ON public.notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.notify_post_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor text := COALESCE(NEW.author_name, 'Um membro');
  _username text;
  _author uuid;
  _title text;
  _body text;
BEGIN
  IF NEW.kind NOT IN ('submission', 'approval', 'change_request') THEN
    RETURN NEW;
  END IF;

  SELECT p.user_id, a.username INTO _author, _username
  FROM public.posts p
  LEFT JOIN public.instagram_accounts a ON a.id = p.instagram_account_id
  WHERE p.id = NEW.post_id;

  _body := COALESCE(NULLIF(NEW.body, ''), 'Publicação de @' || COALESCE(_username, 'conta'));

  IF NEW.kind = 'submission' THEN
    _title := _actor || ' enviou uma publicação para revisão';
    INSERT INTO public.notifications (workspace_id, user_id, post_id, kind, title, body, actor_name)
    SELECT NEW.workspace_id, m.user_id, NEW.post_id, NEW.kind, _title, _body, _actor
    FROM public.workspace_members m
    WHERE m.workspace_id = NEW.workspace_id
      AND m.role IN ('admin', 'editor')
      AND m.user_id <> NEW.user_id;
  ELSE
    IF NEW.kind = 'approval' THEN
      _title := _actor || ' aprovou sua publicação';
    ELSE
      _title := _actor || ' solicitou alterações na sua publicação';
    END IF;
    IF _author IS NOT NULL AND _author <> NEW.user_id THEN
      INSERT INTO public.notifications (workspace_id, user_id, post_id, kind, title, body, actor_name)
      VALUES (NEW.workspace_id, _author, NEW.post_id, NEW.kind, _title, _body, _actor);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER post_comments_notify
AFTER INSERT ON public.post_comments
FOR EACH ROW EXECUTE FUNCTION public.notify_post_review();