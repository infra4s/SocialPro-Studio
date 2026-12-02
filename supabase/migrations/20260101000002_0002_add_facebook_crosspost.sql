ALTER TABLE public.instagram_accounts
  ADD COLUMN IF NOT EXISTS facebook_page_id text,
  ADD COLUMN IF NOT EXISTS facebook_page_name text;

ALTER TABLE public.instagram_account_secrets
  ADD COLUMN IF NOT EXISTS facebook_page_token text;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS publish_to_facebook boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS facebook_post_id text,
  ADD COLUMN IF NOT EXISTS facebook_error text;