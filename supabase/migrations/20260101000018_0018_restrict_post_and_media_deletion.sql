ALTER POLICY "posts delete" ON public.posts USING (
  public.is_workspace_member(workspace_id, auth.uid()) AND (
    public.has_workspace_role(workspace_id, auth.uid(), 'admin')
    OR public.has_workspace_role(workspace_id, auth.uid(), 'editor')
    OR (user_id = auth.uid() AND status = 'draft')
  )
);
ALTER POLICY "post media delete" ON public.post_media USING (
  EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_media.post_id
    AND public.is_workspace_member(p.workspace_id, auth.uid())
    AND (p.user_id = auth.uid()
      OR public.has_workspace_role(p.workspace_id, auth.uid(), 'admin')
      OR public.has_workspace_role(p.workspace_id, auth.uid(), 'editor')))
);
ALTER POLICY "media delete" ON public.media_assets USING (
  public.is_workspace_member(workspace_id, auth.uid()) AND (
    user_id = auth.uid()
    OR public.has_workspace_role(workspace_id, auth.uid(), 'admin')
    OR public.has_workspace_role(workspace_id, auth.uid(), 'editor'))
);
-- Prevent impersonating the uploader to bypass author-only deletion.
ALTER POLICY "media insert" ON public.media_assets WITH CHECK (
  public.is_workspace_member(workspace_id, auth.uid()) AND user_id = auth.uid()
);
ALTER POLICY "media delete" ON storage.objects USING (
  bucket_id = 'media'
  AND public.is_workspace_member(((storage.foldername(name))[1])::uuid, auth.uid())
  AND (COALESCE(owner_id, owner::text) = auth.uid()::text
    OR public.has_workspace_role(((storage.foldername(name))[1])::uuid, auth.uid(), 'admin')
    OR public.has_workspace_role(((storage.foldername(name))[1])::uuid, auth.uid(), 'editor'))
);