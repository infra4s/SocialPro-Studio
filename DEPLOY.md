# Deploy no Supabase — 4Scale Social

Projeto: `fndswqzuszjnhxknnpcr` · URL: `https://fndswqzuszjnhxknnpcr.supabase.co`

Rode os comandos no PowerShell, dentro da pasta `insta-schedule-star-main`. O Supabase CLI roda via `npx` (precisa do Node 18+). Esta etapa não usa `node_modules`, então pode rodar mesmo dentro do Google Drive.

---

## 1. Conectar o CLI ao projeto

```powershell
npx supabase login
```

```powershell
npx supabase link --project-ref fndswqzuszjnhxknnpcr
```

O `link` pede a senha do banco (Project Settings › Database).

## 2. Criar o banco (migrations)

```powershell
npx supabase db push
```

Isso aplica as 22 migrations de `supabase/migrations/` em ordem. Confira em **Table Editor** se as 21 tabelas existem (`posts`, `workspaces`, `instagram_accounts`…).

## 3. Criar o bucket de mídia

As migrations criam só as regras de acesso, não o bucket. No **SQL Editor**:

```sql
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;
```

O bucket **precisa ser privado**: o app usa URLs assinadas.

## 4. Cadastrar os secrets das Edge Functions

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já vêm prontos. Cadastre o resto, trocando os valores entre `< >`.

Gere um `CRON_SECRET` aleatório e **guarde o valor** (ele é usado de novo no passo 8):

```powershell
-join ((48..57) + (97..102) | Get-Random -Count 64 | ForEach-Object { [char]$_ })
```

```powershell
npx supabase secrets set APP_URL=https://socialpro.4scale.com.br META_REDIRECT_URI=https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/instagram-oauth-callback
```

```powershell
npx supabase secrets set INSTAGRAM_APP_ID=<id> INSTAGRAM_APP_SECRET=<secret>
```

```powershell
npx supabase secrets set RESEND_API_KEY=<re_...> "EMAIL_FROM=4Scale Social <noreply@socialpro.4scale.com.br>" CRON_SECRET=<valor_gerado>
```

Opcional, só se ainda existirem contas antigas conectadas via Facebook Login:

```powershell
npx supabase secrets set META_APP_ID=<id> META_APP_SECRET=<secret>
```

Confira com:

```powershell
npx supabase secrets list
```

- **`APP_URL`** é o endereço onde o app roda em produção. Para lá voltam o login do Instagram e os links de convite e aprovação. A conexão de contas só é iniciada a partir dessa origem.
- **`EMAIL_FROM`** precisa usar um domínio verificado no Resend (Resend › Domains).
- **Resend é opcional.** Sem `RESEND_API_KEY`, o convite é criado e a tela Equipe mostra o link para você copiar e mandar à pessoa.

## 5. Publicar as Edge Functions

```powershell
npx supabase functions deploy
```

Isso publica as 15 funções. O `supabase/config.toml` já define `verify_jwt = false` em todas, porque cada função valida o acesso internamente.

### Teste rápido

Sem o secret, a função precisa responder **401**:

```powershell
curl.exe -i -X POST https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/process-scheduled-posts
```

Com o secret, a resposta precisa ser `{"processed":0,"results":[]}`:

```powershell
curl.exe -X POST https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/process-scheduled-posts -H "Authorization: Bearer <CRON_SECRET>"
```

## 6. Configurar o Auth

Em **Authentication › URL Configuration**:

| Campo | Valor |
|---|---|
| Site URL | `https://socialpro.4scale.com.br` (o mesmo do `APP_URL`) |
| Redirect URLs | `https://socialpro.4scale.com.br/**`, `http://localhost:8080/**` e a URL de preview do Google AI Studio seguida de `/**` |

O cadastro, a recuperação de senha e o aceite de convite usam `window.location.origin`. Uma origem que não estiver nessa lista é recusada.

Em **Authentication › Emails › SMTP Settings**, ative o SMTP próprio com o Resend (`smtp.resend.com`, porta `465`, usuário `resend`, senha = `RESEND_API_KEY`). O SMTP padrão do Supabase envia só alguns e-mails por hora e quebra cadastro e recuperação de senha.

## 7. Criar o primeiro administrador

A migration 0010 dá o papel de admin da plataforma a `carlos@4scale.com.br`, mas só se esse usuário já existir. Num banco novo ele ainda não existe. Então:

1. Crie a conta pelo próprio app (`/auth` › Criar conta) e confirme o e-mail.
2. No **SQL Editor**, rode:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where lower(email) = 'carlos@4scale.com.br'
on conflict do nothing;
```

3. Entre de novo no app e crie a organização.

## 8. Agendador (publicação a cada 5 min e renovação diária de tokens)

1. Em **Database › Extensions**, ative `pg_cron` e `pg_net`.
2. Abra `supabase/cron-process-scheduled-posts.sql`, troque `<CRON_SECRET>` pelo valor do passo 4 e rode no **SQL Editor**. Não salve o arquivo com o segredo.
   O arquivo cria dois jobs: `process-scheduled-posts` (a cada 5 min) e `refresh-instagram-tokens` (todo dia às 06:00 UTC, renova os tokens do Instagram que vencem em até 15 dias).
3. Para conferir: `select * from cron.job;`. Depois de alguns minutos, veja o resultado com `select * from cron.job_run_details order by start_time desc limit 5;`.

## 9. App da Meta (Instagram Login)

Em **Meta for Developers › Instagram › API setup with Instagram login › Business login settings**:

- **OAuth redirect URI:** `https://fndswqzuszjnhxknnpcr.supabase.co/functions/v1/instagram-oauth-callback`. Precisa ser idêntica ao `META_REDIRECT_URI`, caractere por caractere. Remova a URI antiga do domínio do Lovable.
- **Permissões:** `instagram_business_basic` e `instagram_business_content_publish`.
- **Modo Desenvolvimento:** só contas cadastradas como testadoras do Instagram conseguem conectar.

## 10. Frontend (local e Google AI Studio)

1. Pegue a **Publishable key** em Project Settings › API Keys e coloque em `.env` como `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. No AI Studio, configure as mesmas três variáveis `VITE_SUPABASE_*`. **Nunca** coloque lá a service role nem os secrets da Meta ou do Resend.
3. Para rodar localmente, copie o projeto para uma pasta **fora do Google Drive** (ex.: `C:\dev\4scale-social`) e, nessa pasta:

```powershell
npm install
```

```powershell
npm run dev
```

O app abre em http://localhost:8080.

## 11. Teste de ponta a ponta

1. Login e criação da organização.
2. **Contas › Conectar:** autorizar no Instagram, voltar para `/contas`, confirmar a conta.
3. **Nova publicação:** fazer upload de mídia (testa o bucket) e usar **Publicar agora** (testa `meta-publish`).
4. Agendar uma publicação para daqui a 5 minutos e conferir se o status passa a **Publicado** (testa o cron).
5. **Equipe › Convidar:** conferir se o e-mail chega (testa o Resend) e se o link `/convite/...` abre.
6. **Contas › Link de aprovação:** abrir o link numa janela anônima e aprovar uma publicação.

Erros das funções aparecem em **Edge Functions › (função) › Logs**.

---

### Dados do projeto antigo

Este guia cria um banco **vazio**. Usuários, publicações, mídias e tokens do projeto antigo (`tdlermhyedggcqukylvw`) não vêm junto. Para trazer esses dados, é preciso exportar do projeto antigo (`pg_dump` com a connection string dele e cópia do bucket `media`). Se ele estava no Lovable Cloud, pode ser que não haja acesso direto ao banco. Mesmo migrando os dados, as contas do Instagram terão de ser **reconectadas**, porque a redirect URI mudou.
