-- Agenda o processador de publicações a cada 5 minutos (rodar UMA vez no SQL Editor do Supabase).
-- Requer as extensões pg_cron e pg_net (Database > Extensions).
-- Troque <CRON_SECRET> pelo mesmo valor cadastrado nos secrets das Edge Functions.
-- Não versionado em supabase/migrations porque contém o segredo.

select cron.schedule(
  'process-scheduled-posts',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := 'https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/process-scheduled-posts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 140000
  );
  $$
);

-- Renovação diária dos tokens do Instagram Login (03:00 de Brasília = 06:00 UTC).
-- Renova contas conectadas cujo token vence nos próximos 15 dias.
select cron.schedule(
  'refresh-instagram-tokens',
  '0 6 * * *',
  $$
  select net.http_post(
    url     := 'https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/refresh-instagram-tokens',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 140000
  );
  $$
);
