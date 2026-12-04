-- Integração com o Google Agenda: um calendário próprio por workspace com os posts agendados.
-- Todas as tabelas são acessadas só pelas Edge Functions (service_role); o app lê o status por função.

CREATE TABLE public.google_calendar_connections (
  workspace_id uuid PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE CASCADE,
  google_email text,
  calendar_id text NOT NULL,
  calendar_name text,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'error')),
  last_error text,
  last_sync_at timestamptz,
  connected_by uuid,
  connected_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.google_calendar_connections TO service_role;
ALTER TABLE public.google_calendar_connections ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.google_calendar_secrets (
  workspace_id uuid PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  access_token text,
  access_expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.google_calendar_secrets TO service_role;
ALTER TABLE public.google_calendar_secrets ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.google_oauth_states (
  nonce text PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.google_oauth_states TO service_role;
ALTER TABLE public.google_oauth_states ENABLE ROW LEVEL SECURITY;

-- Evento do Google criado para cada post. Sem FK em post_id: o evento precisa ser apagado
-- no Google mesmo depois que o post for excluído.
CREATE TABLE public.google_calendar_events (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  post_id uuid NOT NULL,
  event_id text NOT NULL,
  signature text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, post_id)
);
GRANT ALL ON public.google_calendar_events TO service_role;
ALTER TABLE public.google_calendar_events ENABLE ROW LEVEL SECURITY;
