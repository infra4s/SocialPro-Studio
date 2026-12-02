DROP POLICY IF EXISTS "media read" ON storage.objects;
DROP POLICY IF EXISTS "media delete" ON storage.objects;
DROP POLICY IF EXISTS "media upload" ON storage.objects;
CREATE POLICY "media read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'media' AND public.is_workspace_member(((storage.foldername(name))[1])::uuid, auth.uid()));
CREATE POLICY "media upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'media' AND public.is_workspace_member(((storage.foldername(name))[1])::uuid, auth.uid()));
CREATE POLICY "media delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'media' AND public.is_workspace_member(((storage.foldername(name))[1])::uuid, auth.uid()));