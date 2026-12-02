CREATE OR REPLACE FUNCTION public.protect_post_workflow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  review_workspace uuid;
  can_review boolean;
  approval_changed boolean;
BEGIN
  -- Only the verified service role may write publication results. A missing uid is not authority.
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF actor IS NULL OR auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'Autenticação necessária.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    review_workspace := NEW.workspace_id;
    approval_changed := true;
    IF NEW.status NOT IN ('draft', 'scheduled')
       OR NEW.published_at IS NOT NULL OR NEW.instagram_media_id IS NOT NULL
       OR NEW.facebook_post_id IS NOT NULL OR NEW.error_message IS NOT NULL
       OR NEW.facebook_error IS NOT NULL THEN
      RAISE EXCEPTION 'Resultados de publicação só podem ser definidos pelo servidor.' USING ERRCODE = '42501';
    END IF;
  ELSE
    review_workspace := OLD.workspace_id;
    approval_changed := NEW.approval_status IS DISTINCT FROM OLD.approval_status;
    IF (NEW.status IS DISTINCT FROM OLD.status AND
          (NEW.status NOT IN ('draft', 'scheduled') OR OLD.status = 'processing'))
       OR NEW.published_at IS DISTINCT FROM OLD.published_at
       OR NEW.instagram_media_id IS DISTINCT FROM OLD.instagram_media_id
       OR NEW.facebook_post_id IS DISTINCT FROM OLD.facebook_post_id
       OR NEW.error_message IS DISTINCT FROM OLD.error_message
       OR NEW.facebook_error IS DISTINCT FROM OLD.facebook_error THEN
      RAISE EXCEPTION 'Resultados de publicação só podem ser definidos pelo servidor.' USING ERRCODE = '42501';
    END IF;
  END IF;

  can_review := public.has_workspace_role(review_workspace, actor, 'admin')
             OR public.has_workspace_role(review_workspace, actor, 'editor');
  IF NOT can_review THEN
    IF (TG_OP = 'INSERT' AND
          (NEW.approval_status NOT IN ('not_required', 'pending')
           OR NEW.approval_reviewed_by IS NOT NULL OR NEW.approval_reviewed_at IS NOT NULL))
       OR (TG_OP = 'UPDATE' AND
          ((approval_changed AND NEW.approval_status <> 'pending')
           OR NEW.approval_reviewed_by IS DISTINCT FROM OLD.approval_reviewed_by
           OR NEW.approval_reviewed_at IS DISTINCT FROM OLD.approval_reviewed_at)) THEN
      RAISE EXCEPTION 'Somente administradores e gestores podem revisar publicações.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Review identity/time are database-owned, never trusted from the browser.
  IF can_review AND (approval_changed OR
       (TG_OP = 'UPDATE' AND
        (NEW.approval_reviewed_by IS DISTINCT FROM OLD.approval_reviewed_by
         OR NEW.approval_reviewed_at IS DISTINCT FROM OLD.approval_reviewed_at))) THEN
    IF NEW.approval_status IN ('approved', 'changes_requested') THEN
      NEW.approval_reviewed_by := actor;
      NEW.approval_reviewed_at := statement_timestamp();
    ELSE
      NEW.approval_reviewed_by := NULL;
      NEW.approval_reviewed_at := NULL;
    END IF;
  END IF;
  IF approval_changed AND NEW.approval_status = 'pending' THEN
    NEW.approval_requested_at := statement_timestamp();
    NEW.approval_reviewed_by := NULL;
    NEW.approval_reviewed_at := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.approval_requested_at := OLD.approval_requested_at;
  ELSE
    NEW.approval_requested_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_post_workflow() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER posts_00_protect_workflow
BEFORE INSERT OR UPDATE ON public.posts
FOR EACH ROW EXECUTE FUNCTION public.protect_post_workflow();
COMMENT ON FUNCTION public.protect_post_workflow() IS 'Step 2: protects reviewer decisions and publication results; retains not_required creation default and existing approval enforcement.';