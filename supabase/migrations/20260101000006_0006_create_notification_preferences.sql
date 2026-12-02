CREATE TABLE public.notification_preferences (
  user_id uuid PRIMARY KEY,
  inapp_submission boolean NOT NULL DEFAULT true,
  email_submission boolean NOT NULL DEFAULT false,
  inapp_approval boolean NOT NULL DEFAULT true,
  email_approval boolean NOT NULL DEFAULT false,
  inapp_change_request boolean NOT NULL DEFAULT true,
  email_change_request boolean NOT NULL DEFAULT false,
  inapp_published boolean NOT NULL DEFAULT true,
  email_published boolean NOT NULL DEFAULT false,
  inapp_failed boolean NOT NULL DEFAULT true,
  email_failed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own prefs read" ON public.notification_preferences
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own prefs insert" ON public.notification_preferences
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own prefs update" ON public.notification_preferences
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.wants_inapp(_user_id uuid, _kind text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT CASE _kind
       WHEN 'submission' THEN p.inapp_submission
       WHEN 'approval' THEN p.inapp_approval
       WHEN 'change_request' THEN p.inapp_change_request
       WHEN 'published' THEN p.inapp_published
       WHEN 'failed' THEN p.inapp_failed
       ELSE true END
     FROM public.notification_preferences p WHERE p.user_id = _user_id),
    true);
$$;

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
      AND m.user_id <> NEW.user_id
      AND public.wants_inapp(m.user_id, NEW.kind::text);
  ELSE
    IF NEW.kind = 'approval' THEN
      _title := _actor || ' aprovou sua publicação';
    ELSE
      _title := _actor || ' solicitou alterações na sua publicação';
    END IF;
    IF _author IS NOT NULL AND _author <> NEW.user_id AND public.wants_inapp(_author, NEW.kind::text) THEN
      INSERT INTO public.notifications (workspace_id, user_id, post_id, kind, title, body, actor_name)
      VALUES (NEW.workspace_id, _author, NEW.post_id, NEW.kind, _title, _body, _actor);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;