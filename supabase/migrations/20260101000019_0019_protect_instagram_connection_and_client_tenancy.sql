ALTER POLICY "ig insert" ON public.instagram_accounts WITH CHECK (false);
ALTER POLICY "ig update" ON public.instagram_accounts
USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'))
WITH CHECK (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'));
ALTER POLICY "clients insert" ON public.clients WITH CHECK (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'));
ALTER POLICY "clients update" ON public.clients
USING (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'))
WITH CHECK (public.has_workspace_role(workspace_id, auth.uid(), 'admin') OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'));

CREATE OR REPLACE FUNCTION public.protect_account_connection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
      RAISE EXCEPTION 'A identidade e a organização da conta não podem ser alteradas.' USING ERRCODE='42501';
    END IF;
  END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Autenticação necessária.' USING ERRCODE='42501';
    END IF;
    IF TG_OP='INSERT' THEN
      RAISE EXCEPTION 'Contas só podem ser criadas pela conexão oficial.' USING ERRCODE='42501';
    END IF;
    IF NOT (public.has_workspace_role(OLD.workspace_id,auth.uid(),'admin') OR public.has_workspace_role(OLD.workspace_id,auth.uid(),'editor')) THEN
      RAISE EXCEPTION 'Somente administradores e gestores podem gerenciar contas.' USING ERRCODE='42501';
    END IF;
    -- Only client reassignment is browser-editable; provider metadata is server-owned.
    IF (to_jsonb(NEW)-ARRAY['client_id','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['client_id','updated_at']) THEN
      RAISE EXCEPTION 'Dados de conexão só podem ser atualizados pelo servidor.' USING ERRCODE='42501';
    END IF;
  END IF;
  IF TG_OP='INSERT' OR NEW.client_id IS DISTINCT FROM OLD.client_id THEN
    IF NEW.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id) THEN
      RAISE EXCEPTION 'O cliente deve pertencer à mesma organização da conta.' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.protect_account_connection() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ig_00_protect_connection BEFORE INSERT OR UPDATE ON public.instagram_accounts FOR EACH ROW EXECUTE FUNCTION public.protect_account_connection();

CREATE OR REPLACE FUNCTION public.protect_client_tenancy()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
    RAISE EXCEPTION 'A identidade e a organização do cliente não podem ser alteradas.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.protect_client_tenancy() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER clients_00_protect_tenancy BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.protect_client_tenancy();
COMMENT ON FUNCTION public.protect_account_connection() IS 'Step 5: official server-only account creation and connection metadata; immutable identity/workspace and same-workspace client assignments.';