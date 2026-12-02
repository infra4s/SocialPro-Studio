ALTER POLICY "own notifications read" ON public.notifications
  USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id, auth.uid()));

ALTER POLICY "own notifications update" ON public.notifications
  USING (user_id = auth.uid() AND public.is_workspace_member(workspace_id, auth.uid()))
  WITH CHECK (user_id = auth.uid() AND public.is_workspace_member(workspace_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.protect_notification_read_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL
    OR OLD.user_id IS DISTINCT FROM auth.uid()
    OR NOT public.is_workspace_member(OLD.workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Você não pode alterar esta notificação.' USING ERRCODE = '42501';
  END IF;

  IF (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
    RAISE EXCEPTION 'Somente o estado de leitura da notificação pode ser alterado.' USING ERRCODE = '42501';
  END IF;

  IF NEW.read_at IS DISTINCT FROM OLD.read_at AND NEW.read_at IS NOT NULL THEN
    NEW.read_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER notifications_00_protect_read_state
BEFORE UPDATE ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.protect_notification_read_state();

COMMENT ON FUNCTION public.protect_notification_read_state() IS
  'Authenticated recipients in an active workspace may change only read_at; non-null read timestamps are stamped by the database. Verified service_role retains server-owned notification management.';