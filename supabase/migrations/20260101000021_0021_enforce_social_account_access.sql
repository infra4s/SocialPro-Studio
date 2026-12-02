CREATE TABLE public.instagram_account_access (
  account_id uuid NOT NULL REFERENCES public.instagram_accounts(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.workspace_members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, member_id)
);
GRANT SELECT ON public.instagram_account_access TO authenticated;
GRANT ALL ON public.instagram_account_access TO service_role;
ALTER TABLE public.instagram_account_access ENABLE ROW LEVEL SECURITY;

-- One-time preservation only: new members and new accounts receive no implicit grants.
INSERT INTO public.instagram_account_access(account_id, member_id)
SELECT a.id, m.id FROM public.workspace_members m
JOIN public.instagram_accounts a ON a.workspace_id = m.workspace_id
WHERE m.role = 'viewer';

CREATE OR REPLACE FUNCTION public.can_access_instagram_account(_account_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.instagram_accounts a
    JOIN public.workspace_members m ON m.workspace_id = a.workspace_id
    WHERE a.id = _account_id AND m.user_id = _user_id AND m.status = 'active'
      AND (m.role IN ('admin','editor') OR EXISTS (
        SELECT 1 FROM public.instagram_account_access g WHERE g.account_id = a.id AND g.member_id = m.id
      ))
  );
$$;
REVOKE ALL ON FUNCTION public.can_access_instagram_account(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_instagram_account(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_access_post_account(_workspace_id uuid, _account_id uuid, _author_id uuid, _status public.post_status, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_workspace_member(_workspace_id, _user_id) AND (
    (_account_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.instagram_accounts a WHERE a.id = _account_id AND a.workspace_id = _workspace_id
    ) AND public.can_access_instagram_account(_account_id, _user_id))
    OR (_account_id IS NULL AND (
      public.has_workspace_role(_workspace_id,_user_id,'admin')
      OR public.has_workspace_role(_workspace_id,_user_id,'editor')
      OR (_author_id = _user_id AND _status = 'draft')
    ))
  );
$$;
REVOKE ALL ON FUNCTION public.can_access_post_account(uuid,uuid,uuid,public.post_status,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_post_account(uuid,uuid,uuid,public.post_status,uuid) TO authenticated, service_role;

CREATE POLICY "account grants read" ON public.instagram_account_access FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.id = member_id
    AND public.is_workspace_member(m.workspace_id,auth.uid()) AND (
      m.user_id = auth.uid() OR public.has_workspace_role(m.workspace_id,auth.uid(),'admin')
      OR public.has_workspace_role(m.workspace_id,auth.uid(),'editor')
    ))
);

CREATE OR REPLACE FUNCTION public.set_instagram_account_access(_member_id uuid, _account_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _member public.workspace_members; _ids uuid[] := COALESCE(_account_ids, '{}'::uuid[]);
BEGIN
  SELECT * INTO _member FROM public.workspace_members WHERE id = _member_id FOR UPDATE;
  IF _member.id IS NULL OR NOT (
    public.has_workspace_role(_member.workspace_id,auth.uid(),'admin')
    OR public.has_workspace_role(_member.workspace_id,auth.uid(),'editor')
  ) THEN RAISE EXCEPTION 'Somente administradores e gestores da organização podem gerenciar acessos.' USING ERRCODE='42501'; END IF;
  IF _member.role <> 'viewer' THEN RAISE EXCEPTION 'Administradores e gestores já acessam todas as contas da organização.' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(_ids) AS requested(id) LEFT JOIN public.instagram_accounts a ON a.id=requested.id
    WHERE a.id IS NULL OR a.workspace_id <> _member.workspace_id) THEN
    RAISE EXCEPTION 'Todas as contas devem pertencer à organização do usuário.' USING ERRCODE='42501';
  END IF;
  DELETE FROM public.instagram_account_access WHERE member_id = _member_id AND NOT (account_id = ANY(_ids));
  INSERT INTO public.instagram_account_access(account_id,member_id)
  SELECT DISTINCT id,_member_id FROM unnest(_ids) AS requested(id) ON CONFLICT DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.set_instagram_account_access(uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_instagram_account_access(uuid,uuid[]) TO authenticated;

-- Restrictive policies intersect, never replace or relax existing workflow/tenancy/delete rules.
CREATE POLICY "ig account scope" ON public.instagram_accounts AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.can_access_instagram_account(id,auth.uid()))
  WITH CHECK (public.can_access_instagram_account(id,auth.uid()));
CREATE POLICY "posts account scope" ON public.posts AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.can_access_post_account(workspace_id,instagram_account_id,user_id,status,auth.uid()))
  WITH CHECK (public.can_access_post_account(workspace_id,instagram_account_id,user_id,status,auth.uid()));
CREATE POLICY "post media account scope" ON public.post_media AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id));
CREATE POLICY "post comments account scope" ON public.post_comments AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id AND p.workspace_id=post_comments.workspace_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id AND p.workspace_id=post_comments.workspace_id));
CREATE POLICY "post versions account scope" ON public.post_versions AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id AND p.workspace_id=post_versions.workspace_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id AND p.workspace_id=post_versions.workspace_id));
CREATE POLICY "notifications account scope" ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
  USING (post_id IS NULL OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id AND p.workspace_id=notifications.workspace_id))
  WITH CHECK (post_id IS NULL OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id=post_id AND p.workspace_id=notifications.workspace_id));

COMMENT ON TABLE public.instagram_account_access IS 'Explicit Social Media account grants. Existing grants backfilled once; new members/accounts receive none. Managed only through authorized RPC. Admin/editor access remains workspace-wide.';