# Contenção pontual de identidades bloqueadas

## Evidência e limites

A conta investigada teve um código `signup_otp` emitido aproximadamente 26 segundos antes da criação no Auth. O código estava marcado como usado, com uma tentativa de verificação. A criação foi registrada como `service_role`, seguida de recuperação e login. A correlação indica passagem pelo fluxo de cadastro por código, mas não identifica o solicitante, comprova posse do e-mail ou estabelece qual Edge Function foi chamada. Não comprova vazamento de chave nem ausência de ataque.

As cópias locais das funções compartilhadas não comprovam suas versões implantadas. Não foram republicadas. Para concluir a proteção contra cadastros abusivos com novos e-mails, obter as versões publicadas das rotas de emissão/validação de código, criação de conta e recuperação, e conferir CAPTCHA, limites por origem e autorização efetiva.

## Alterações aplicadas diretamente no banco

- `enforce_security_account_block()`: o trigger existente agora recusa INSERT em `auth.users` para UUID/e-mail presente na lista de segurança, em vez de criar a conta já banida. A comparação do e-mail também remove espaços nas extremidades. Preservadas as restrições anteriores contra desbloqueio/promoção.
- `claim_password_recovery_request(uuid)`: retorna false para conta inexistente, banida, com perfil bloqueado ou incluída na lista de segurança; preserva o intervalo de 60 segundos. Esta proteção cobre os chamadores dessa função, não todos os endpoints de recuperação do Supabase.
- `consume_signup_code(text,text)`: retorna status genérico invalid para identidades bloqueadas; preserva lock, validade, consumo único e limite de cinco tentativas existentes.
- Códigos existentes de cadastro/acesso vinculados a identidades já bloqueadas foram marcados como usados e tiveram validade encerrada, preservando os registros. Nenhuma nova identidade foi incluída na lista por esta etapa.

Nenhuma tabela, grant ou política global foi alterada. As três funções continuam sem EXECUTE para anon/authenticated e com EXECUTE para service_role. Não foram exigidos CPF/nome globalmente nem senha em todo cadastro. Não foram alterados n8n, pagamentos ou segredos.

## Verificação

Testes SQL passaram:

- Tentativa de INSERT com novo UUID e o e-mail bloqueado, em maiúsculas e com espaços, recusada pelo trigger antes da criação.
- Recuperação da conta bloqueada e de UUID inexistente retorna false.
- Consumo de código para e-mail bloqueado retorna invalid.
- Conta ativa elegível consegue reservar recuperação; segunda reserva imediata é recusada. A alteração deste teste foi desfeita por rollback de subtransação.
- Permissões das funções verificadas após alterações.

Não foram criadas contas para testes nem enviados e-mails, códigos, pedidos ou cobranças. Não houve teste ponta a ponta de cadastro, recuperação, pagamentos ou n8n. As travas não impedem por si só um atacante de tentar novo e-mail nem restringem um operador com controle administrativo do banco.
