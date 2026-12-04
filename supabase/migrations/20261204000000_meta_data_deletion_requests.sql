-- Registro das solicitações de exclusão de dados recebidas da Meta (meta-data-deletion).
-- Guarda só o código de confirmação e o andamento; nenhum dado pessoal ou ID do Instagram.
CREATE TABLE IF NOT EXISTS public.meta_data_deletion_requests (
  confirmation_code text PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  accounts_affected integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- Somente o servidor (service_role) lê e escreve. RLS ligada e sem políticas = navegador sem acesso.
REVOKE ALL ON public.meta_data_deletion_requests FROM anon, authenticated;
GRANT ALL ON public.meta_data_deletion_requests TO service_role;
ALTER TABLE public.meta_data_deletion_requests ENABLE ROW LEVEL SECURITY;
