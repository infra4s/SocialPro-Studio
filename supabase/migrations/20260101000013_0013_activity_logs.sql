CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid,
  user_id uuid,
  actor_email text,
  level text NOT NULL DEFAULT 'info',
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.activity_logs TO authenticated;
GRANT ALL ON public.activity_logs TO service_role;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read logs" ON public.activity_logs FOR SELECT TO authenticated
USING (public.is_platform_admin(auth.uid()));
CREATE INDEX activity_logs_created_idx ON public.activity_logs (created_at DESC);

CREATE OR REPLACE FUNCTION public.log_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _row jsonb := to_jsonb(COALESCE(NEW, OLD));
  _old jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
  _uid uuid := auth.uid();
  _email text;
  _action text := lower(TG_OP);
  _level text := 'info';
  _entity text;
  _label text;
  _desc text;
BEGIN
  BEGIN
    SELECT email INTO _email FROM auth.users WHERE id = _uid;
    _entity := CASE TG_TABLE_NAME
      WHEN 'posts' THEN 'Publicação' WHEN 'instagram_accounts' THEN 'Conta Instagram'
      WHEN 'clients' THEN 'Cliente' WHEN 'workspace_members' THEN 'Membro da equipe'
      WHEN 'account_approvals' THEN 'Cadastro' WHEN 'media_assets' THEN 'Mídia' ELSE TG_TABLE_NAME END;
    _label := COALESCE(_row->>'username', _row->>'name', _row->>'email', left(_row->>'caption', 60), _row->>'id');
    _desc := CASE TG_OP WHEN 'INSERT' THEN 'criado' WHEN 'DELETE' THEN 'excluído' ELSE 'atualizado' END;

    IF TG_OP = 'UPDATE' THEN
      IF _row = _old - 'updated_at' || jsonb_build_object('updated_at', _row->'updated_at') THEN RETURN NULL; END IF;
      IF TG_TABLE_NAME = 'posts' AND _row->>'status' IS DISTINCT FROM _old->>'status' THEN
        _action := 'status';
        _desc := 'status alterado para ' || (_row->>'status');
        IF _row->>'status' = 'failed' THEN _level := 'error'; _desc := 'falhou: ' || COALESCE(_row->>'error_message', 'erro desconhecido'); END IF;
      ELSIF TG_TABLE_NAME = 'posts' AND _row->>'approval_status' IS DISTINCT FROM _old->>'approval_status' THEN
        _action := 'approval'; _desc := 'aprovação: ' || (_row->>'approval_status');
      ELSIF TG_TABLE_NAME = 'instagram_accounts' AND _row->>'connection_status' IS DISTINCT FROM _old->>'connection_status' THEN
        _action := 'status'; _desc := 'conexão: ' || (_row->>'connection_status');
        IF _row->>'connection_status' IN ('error','expired') THEN _level := 'error'; END IF;
      ELSIF TG_TABLE_NAME = 'workspace_members' AND _row->>'role' IS DISTINCT FROM _old->>'role' THEN
        _action := 'role'; _desc := 'função alterada para ' || (_row->>'role');
      ELSIF TG_TABLE_NAME = 'workspace_members' AND _row->>'status' IS DISTINCT FROM _old->>'status' THEN
        _action := 'status'; _desc := 'status alterado para ' || (_row->>'status');
      ELSIF TG_TABLE_NAME = 'account_approvals' AND _row->>'status' IS DISTINCT FROM _old->>'status' THEN
        _action := 'status'; _desc := 'cadastro ' || (_row->>'status');
      END IF;
    END IF;

    INSERT INTO public.activity_logs (workspace_id, user_id, actor_email, level, action, entity, entity_id, description)
    VALUES (NULLIF(_row->>'workspace_id','')::uuid, _uid, _email, _level, _action, _entity, _row->>COALESCE(NULL,'id'),
            _entity || ' ' || COALESCE('"' || _label || '" ', '') || _desc);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NULL;
END; $$;

CREATE TRIGGER log_posts AFTER INSERT OR UPDATE OR DELETE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER log_instagram_accounts AFTER INSERT OR UPDATE OR DELETE ON public.instagram_accounts FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER log_clients AFTER INSERT OR UPDATE OR DELETE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER log_workspace_members AFTER INSERT OR UPDATE OR DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER log_account_approvals AFTER INSERT OR UPDATE OR DELETE ON public.account_approvals FOR EACH ROW EXECUTE FUNCTION public.log_activity();
CREATE TRIGGER log_media_assets AFTER INSERT OR DELETE ON public.media_assets FOR EACH ROW EXECUTE FUNCTION public.log_activity();