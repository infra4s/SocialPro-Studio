# Roadmap

- [x] Auditoria passo 2: proteger aprovação e resultados de publicações; 35 testes PostgreSQL isolados e tentativa autenticada de falsificação bloqueada.
- [x] Auditoria passo 3: organização/autor imutáveis, conta na mesma organização e checagem no publicador; 93 testes e tentativa autenticada bloqueada, sem alterar registros existentes.
- [x] Auditoria passo 4: exclusão restrita por autoria/função em posts, anexos, biblioteca e arquivos; 144 testes e exclusão de mídia temporária pela sessão real, sem remover conteúdo anterior.
- [x] Auditoria passo 5: proteger metadados das conexões e organização/identidade de contas/clientes; 196 testes e adulteração autenticada bloqueada sem alterar dados existentes.
- [x] Auditoria passo 6: notificações permitem apenas alterar leitura pelo destinatário ativo; 238 testes aprovados e bloqueio de adulteração/leitura persistente validados com sessão real, usando notificação temporária.
- [x] Auditoria passo 7: admin/gestor acessam todas as contas da organização e gerenciam atribuições em Equipe; Social Media usa contas atribuídas, com 2 acessos atuais preservados. 269 testes aprovados; salvar atribuições atuais e conferir após recarga validado com sessão real, sem alterar publicações ou contas.

- [x] Isolar Logs por organização, incluindo acesso e listagem.

- [x] Música na criação de publicação — descartado (API da Meta não permite)
- [x] Localização na criação de publicação (busca de lugares da Meta)
- [x] Localização na prévia do Instagram
- [x] Publicar também no Facebook (opção por post + cron publica na página)
- [x] Conectar página do Facebook junto com o Instagram no OAuth da Meta
- [x] Fluxo de aprovação (comentários, aprovar, solicitar alterações; bloqueio de agendamento sem aprovação)
- [x] Histórico de versões por publicação (comparar e restaurar antes do agendamento)
- [x] Filtro "Somente conflitos" no calendário (mostra apenas publicações com horários próximos na mesma conta)
- [x] Filtros de conta e intervalo de datas no modo de conflitos do calendário
- [ ] Pendente do usuário: credenciais META_APP_ID / META_APP_SECRET / META_REDIRECT_URI
- [x] Múltiplas contas por agência: clientes, conectar nova conta sem substituir, status do token, sincronização, seletor pesquisável "Publicar em"
- [x] Integração Meta multi-cliente: state de uso único, escolha de contas por cliente, regras de conta repetida, bloqueio de visualizadores
- [ ] Proteger o publicador automático com o segredo do agendador (aguarda configuração do agendador)

- [x] Preparar e-mail de aviso sobre novo cadastro para infra@4scale.com.br
- [ ] Ativar entrega dos avisos — aguarda verificação DNS de notify.socialpro.4scale.com.br e publicação
- [x] Adicionar lucas_deangeli@4scale.com.br como administrador
- [x] Organizações: cadastro sem aprovação, "Criar Organização", convites por e-mail, aprovação externa por link, usuários atuais em 4SCALE
