ALTER POLICY "posts update" ON public.posts
  USING (public.is_workspace_member(workspace_id, auth.uid()))
  WITH CHECK (public.is_workspace_member(workspace_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.protect_post_tenancy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Ownership is immutable for every caller, including the publisher.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'A organização e o autor da publicação não podem ser alterados.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Validate new links only, so legacy inconsistencies can still be marked failed.
  IF TG_OP = 'INSERT' OR NEW.instagram_account_id IS DISTINCT FROM OLD.instagram_account_id THEN
    IF NEW.instagram_account_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.instagram_accounts a
      WHERE a.id = NEW.instagram_account_id AND a.workspace_id = NEW.workspace_id
    ) THEN
      RAISE EXCEPTION 'A conta do Instagram deve pertencer à mesma organização da publicação.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_post_tenancy() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER posts_01_protect_tenancy
BEFORE INSERT OR UPDATE ON public.posts
FOR EACH ROW EXECUTE FUNCTION public.protect_post_tenancy();
COMMENT ON FUNCTION public.protect_post_tenancy() IS 'Step 3: immutable post workspace/author and same-workspace account links for all callers; legacy rows remain untouched.';