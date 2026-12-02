# 4Scale Social

Plataforma SaaS de gerenciamento e agendamento de publicações para o Instagram, pensada para agências que administram várias contas profissionais de clientes em um único ambiente.

## Visão geral

- **Agências e clientes**: um workspace por agência, com múltiplos clientes e múltiplas contas do Instagram conectadas por OAuth oficial da Meta (nenhuma senha do Instagram é solicitada ou armazenada).
- **Publicação real**: integração oficial com a **Instagram API with Facebook Login** — agendamento, publicação automática no horário e status de cada publicação (Agendado → Processando → Publicado / Falhou).
- **Fluxo de aprovação**: autores enviam publicações para revisão; revisores comentam, aprovam ou pedem alterações. Publicações pendentes ou devolvidas não podem ser agendadas.
- **Colaboração**: histórico de versões por publicação (comparação campo a campo e restauração), comentários, notificações no app com preferências por usuário (app/e-mail).
- **Operação**: calendário editorial mensal/semanal com arrastar-e-soltar para reagendar, detecção de conflitos de horário por conta (janela de 30 min), importação em lote via CSV com validação e exportação do resultado.

## Funcionalidades

| Módulo | O que faz |
| --- | --- |
| Dashboard | Cards resumo (contas, agendadas, publicadas, com erro), próximas publicações e calendário resumido |
| Calendário | Visões mensal/semanal, drag-and-drop para reagendar, conflitos de horário, filtros por conta/período/somente conflitos |
| Publicações | Filtros por status/conta/período/tipo, tabela com ações (visualizar, editar, cancelar, excluir), revisão em massa (aprovar/devolver) |
| Nova publicação | Seletor de conta (avatar + @username), formatos Post/Carrossel/Reel/Story, upload com drag-and-drop, carrossel reordenável, legenda com contador e hashtags, localização (busca de lugares via API da Meta), prévia estilo Instagram, Publicar agora ou Agendar com resumo de confirmação |
| Biblioteca | Grade de mídias com upload, busca, visualização, exclusão e seleção para novas publicações |
| Contas | Conexão OAuth da Meta, múltiplas contas simultâneas por cliente, status do token, sincronização, reconexão e desconexão |
| Equipe | Membros com perfis Administrador / Editor / Visualizador |
| Configurações | Perfil, workspace, fuso horário, integrações (credenciais da Meta), segurança e preferências de notificação |

## Stack

- **Frontend**: SPA React 19 + Vite + React Router DOM, TanStack Query, Tailwind CSS v4, shadcn/ui, lucide-react, sonner.
- **Backend**: Supabase — PostgreSQL com Row Level Security, Auth (e-mail/senha), Storage (bucket privado `media` com URLs assinadas), triggers e RPCs `SECURITY DEFINER`, e **Edge Functions** (Deno) em `supabase/functions/` para tudo que exige segredos.
- **Linguagem**: TypeScript em todo o projeto.

## Estrutura

```
index.html · src/main.tsx · src/App.tsx (rotas React Router + guarda de autenticação)
src/
├── pages/                 # auth, dashboard, calendario, publicacoes, biblioteca, contas, equipe,
│                          # configuracoes, aprovacoes, logs, convite, aprovacao-externa, legais
├── components/            # post-composer, review-dialog, app-shell, ui/ (shadcn)…
├── hooks/                 # use-workspace, use-posts, use-approval
├── lib/api.ts             # supabase.functions.invoke(...) para cada Edge Function
└── integrations/supabase/ # cliente do navegador + tipos
supabase/
├── functions/             # Edge Functions (Deno) + _shared/
├── migrations/            # SQL do banco (ordem cronológica)
└── cron-process-scheduled-posts.sql
```

## Banco de dados

Principais tabelas (todas com RLS escopada por workspace via RPCs `is_workspace_member` / `has_workspace_role`):

- `profiles`, `workspaces` (fuso horário, owner), `workspace_members` (UNIQUE workspace+usuário, papel)
- `clients` — cliente da agência; cada conta do Instagram pertence a um cliente
- `instagram_accounts` — dados públicos da conta; `instagram_account_secrets` — tokens (acesso somente `service_role`)
- `posts` (status, agendamento, fuso, aprovação, localização, crosspost) · `post_media` · `media_assets`
- `post_versions` — histórico imutável de versões · `post_comments` — comentários e eventos de revisão
- `notifications` · `notification_preferences` — notificações e canais por usuário

Fluxo de agendamento: criação → conta → mídia → legenda → data/hora → **Agendada**; um processador roda a cada 5 minutos, publica o que chegou ao horário via Graph API e grava **Publicado** ou **Falhou** com a mensagem de erro.

## Integração Meta/Instagram

Funções implementadas:

Fluxo vigente: **Instagram API with Instagram Login** (Business Login for Instagram).

- `metaAuth` — gera a URL `https://www.instagram.com/oauth/authorize` (client_id, redirect_uri, response_type=code, state assinado com HMAC, force_reauth=true). Só inicia se a página estiver na mesma origem de `APP_URL`; caso contrário leva o usuário para `{origem oficial}/contas`.
- `instagram-oauth-callback` (Edge Function) — troca o `code` em `api.instagram.com/oauth/access_token`, obtém token de longa duração em `graph.instagram.com` e deixa a conta pendente até o usuário confirmar.
- `metaDisconnect` — remove tokens e marca a conta como desconectada.
- `metaPublish` — publica imediatamente uma publicação aprovada.
- `process-scheduled-posts` (Edge Function) — publica agendamentos vencidos; exige `Authorization: Bearer <CRON_SECRET>` (pg_cron a cada 5 minutos).

Se a sessão tiver expirado no retorno, o login preserva o caminho (`/contas?meta=select&n=...`) e volta para ele; o cookie `meta_pending` (gravado pelo frontend) é a reserva.

Secrets das Edge Functions:

| Variável | Descrição |
| --- | --- |
| `INSTAGRAM_APP_ID` | Instagram App ID (produto Instagram → API setup with Instagram login). Não é o App ID do Facebook |
| `INSTAGRAM_APP_SECRET` | Instagram App Secret do mesmo produto |
| `META_REDIRECT_URI` | `https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/instagram-oauth-callback` |
| `APP_URL` | Origem do app, para onde o OAuth retorna e base dos links de convite/aprovação |
| `RESEND_API_KEY` / `EMAIL_FROM` | Envio dos convites por e-mail (Resend) |
| `CRON_SECRET` | Token exigido pelo processador de agendados |
| `META_APP_ID` / `META_APP_SECRET` | Legado: só para contas antigas conectadas pelo login do Facebook |

Requisitos no Meta for Developers: produto **Instagram → API setup with Instagram login**; em **Business login settings**, cadastrar a redirect URI **idêntica** a `META_REDIRECT_URI`, caractere por caractere (o campo "URL de callback" de Webhooks não é a redirect URI do OAuth). Permissões: somente `instagram_business_basic` e `instagram_business_content_publish`. Contas precisam ser **profissionais** (Empresa ou Criador); não é necessária página do Facebook. Em modo Desenvolvimento, só contas adicionadas e aceitas como Testadoras do Instagram conectam; para clientes externos são necessários App Review, Verificação da Empresa e app Ativo. A Meta limita cada conta a 100 publicações pela API a cada 24 horas.

## Como rodar

```sh
npm i
npm run dev        # ambiente local (http://localhost:8080)
npm run build    # build de produção
npm run lint     # ESLint
npm run format   # Prettier
```

Frontend: copie `.env.example` para `.env` e preencha `VITE_SUPABASE_*`.

Backend: `supabase link --project-ref fndswqzuszjnhxknnpcr`, `supabase db push` (migrations), crie o bucket privado `media`, cadastre os secrets listados no `.env.example` e rode `supabase functions deploy`. Depois execute `supabase/cron-process-scheduled-posts.sql` no SQL Editor.

> Não rode `npm install` dentro de pastas sincronizadas do Google Drive: a sincronização corrompe o `node_modules`.

## Segurança

- Tokens de acesso ficam exclusivamente em `instagram_account_secrets`, acessíveis apenas ao `service_role` — nunca expostos ao frontend.
- Toda leitura/escrita passa por RLS escopada ao workspace do usuário; papéis ficam em tabela dedicada (`workspace_members`).
- Operações sensíveis (troca de tokens, publicação, sincronização) rodam em Supabase Edge Functions com `SUPABASE_SERVICE_ROLE_KEY`, após validar o usuário.
