# Segurança do Supabase — roteiro de retomada

## Status e limites

- Este roteiro foi organizado durante a pausa solicitada pelo usuário, sem alterações técnicas naquela organização. A retomada pontual posteriormente autorizada e suas correções estão registradas no complemento ao final; a auditoria global continua pendente.
- Última captura apresentada pelo usuário: **155 warnings**, 0 errors, 2 sugestões. Reexecutar o Security Advisor para obter o estado atualizado; essa contagem não equivale ao número de vulnerabilidades.
- Correções anteriores foram aplicadas diretamente no banco, não em arquivos de aplicação. O histórico de commits do app, sozinho, não comprova o estado do banco.
- Não houve auditoria completa das funções restantes. Não afirmar que a configuração está totalmente segura nem que os avisos são inofensivos.
- Não foi apresentada evidência de invasão. Isso não comprova ausência de exploração.

## Restrição prioritária do usuário

**Preservar Pix, cartão de crédito e conexão com o n8n.**

- Não remover permissões em massa para zerar avisos.
- Não exigir sessão de navegador nos webhooks de pagamentos ou integrações de servidor. Verificar a autenticação apropriada de cada serviço (JWT, segredo ou assinatura, conforme implementação).
- Não gerar cobranças reais, pedidos ou alterações de estoque para testar sem autorização específica.
- O usuário manifestou interesse em exigir login e regras de autorização, mas o alcance não foi confirmado: catálogo público, compra como visitante, cadastro e recuperação de senha precisam de definição antes de qualquer bloqueio global.

## Correções já aplicadas e verificadas na conversa

### Estoque

- `adjust_item_stock(uuid,bigint,integer)`: acesso anônimo revogado; autorização interna para `adm`, `gerente_geral` ou `service_role`, usando `get_my_role()` para os papéis de usuário.
- `decrement_stock(text,bigint,integer)` e `decrement_variant_stock(uuid,integer)`: execução restrita ao servidor (`service_role`).
- Testes com `delta = 0`: usuário sem papel autorizado bloqueado; administrador/gerente geral disponíveis e servidor autorizados. Nenhum estoque alterado nesses testes.

### Administração e triggers

- Acesso anônimo revogado nas funções revisadas: `admin_adjust_points`, `admin_delete_product`, `admin_delete_user_coupon`, `admin_delete_variant`, `assign_coupon_to_all_clients`, nas duas assinaturas de `assign_coupon_to_user`, `bulk_update_variant_prices` e `bulk_zero_variant_stock`.
- Mantidas as verificações internas de papel dessas funções e a execução para usuários autenticados e servidor.
- Revogada execução direta por `PUBLIC`, `anon` e `authenticated` das funções `SECURITY DEFINER` que retornam `trigger`; mantido acesso de servidor. Isso não removeu triggers.

### Storage

- Bucket `product-images` mantido público para preservar as URLs das imagens existentes.
- Políticas de INSERT, DELETE e SELECT/listagem restritas a usuários autenticados com papel `adm`, `gerente_geral` ou `logistica`, usando `get_my_role()`.
- Nenhum arquivo de imagem foi removido.

### Consultas administrativas

- Acesso anônimo revogado em `get_all_loyalty_history_admin`, `get_all_user_coupons_admin`, `get_cron_jobs_status`, `get_cron_recent_runs`, `search_profiles_count` e `search_profiles_paginated`.
- Nas duas funções de cron e duas buscas de perfis, acrescentado filtro de autorização para equipe (`adm`, `gerente_geral`, `gerente`, `logistica`) ou servidor. Usuários autenticados sem esses papéis não recebem resultados.
- Testes sem alteração de dados confirmaram bloqueio de resultados para usuário sem autorização e consulta de contagem permitida para administrador e servidor.

### Extensão pg_trgm

- A pedido do usuário, corrigido isoladamente o aviso `Extension in Public`: `pg_trgm` 1.6 movido de `public` para o schema existente `extensions`, sem remover ou atualizar a extensão.
- Não foram encontradas referências textuais às funções/classes/operadores examinados do pg_trgm nas funções de aplicação do banco ou no código de frontend/Edge Functions pesquisado.
- Preservados os identificadores e as classes de operadores dos cinco índices de busca em `profiles` (email, first_name, last_name, cpf_cnpj, phone); todos continuam válidos e prontos.
- Testes de leitura ILIKE nos cinco campos passaram após a mudança, com varredura sequencial desestimulada na transação de teste. A função de similaridade foi testada para `authenticated` e `service_role`.
- Nenhum dado, grant, política RLS, função de pagamento ou integração foi alterado nesta correção. Não foi realizado teste ponta a ponta pelo navegador.
- Atualizar o Advisor para confirmar a remoção desse aviso; a revisão dos demais avisos continua pausada.

## Compatibilidade: evidência e lacunas

### Código localizado

- `src/components/dashboard/OrderItemsEditor.tsx`: chama `adjust_item_stock`.
- `src/components/dashboard/ImageUploader.tsx`: upload no bucket `product-images` e obtenção de URL pública; não foi localizado uso de listagem desse bucket no frontend examinado.
- `supabase/functions/n8n-receive-order/index.ts`: usa `supabaseAdmin` para `get_user_id_by_email`, `decrement_stock` e `decrement_variant_stock`.
- `supabase/functions/n8n-create-client/index.ts`: usa `get_user_id_by_email` via `supabaseAdmin`.
- `src/components/dashboard/CreateOrderModal.tsx`: chama `create_order` no painel administrativo; isso não comprova uso no checkout público.
- `src/pages/ClubDK.tsx`: chama `process_annual_birthday_bonus`, `update_birth_date` e `redeem_coupon`.
- `supabase/functions/process-mercadopago-payment/index.ts`: contém cliente com chave de servidor; o fluxo completo de pagamentos não foi auditado.

### Limites da verificação

- Não foram alterados código de Pix/cartão, configurações do n8n ou funções públicas de checkout nas etapas descritas acima.
- Foram conferidas permissões públicas preservadas em `create_guest_order` e nas duas assinaturas de `create_pending_order_from_local_cart`; acesso de servidor preservado nos decrementos, `get_user_id_by_email` e `finalize_order_payment`.
- Preservar permissões não é prova de funcionamento ponta a ponta.
- Ainda não foram realizados testes completos pelo navegador de pagamento, cadastro, upload ou do fluxo n8n após as correções.

## Roteiro para amanhã

1. **Atualizar o diagnóstico:** obter Export do Security Advisor e consultar definições, grants e políticas atuais. Não confiar apenas no contador ou em migrations antigas.
2. **Mapear dependências:** seguir os fluxos completos de Pix, cartão, checkout, login/cadastro, recuperação de senha e n8n; registrar quais funções precisam de acesso público, autenticado ou de servidor.
3. **Priorizar dados sensíveis e mutações:** revisar funções de criação/consulta de pedidos (inclusive busca por telefone), estoque/kits, perfis, bônus e envio de e-mails. Os nomes das funções não comprovam sua autorização.
4. **Confirmar o alcance do login obrigatório:** decidir se compras como visitante serão desativadas e se o catálogo continuará público. Não bloquear cadastro e recuperação de senha inadvertidamente.
5. **Aplicar regras mínimas por função:** validar identidade, titularidade, papéis, conta bloqueada e entradas relevantes; revisar RLS e grants separadamente. Funções SECURITY DEFINER podem operar sem as restrições de RLS do chamador, conforme os privilégios do proprietário.
6. **Corrigir em lotes pequenos:** registrar o estado anterior, preservar assinaturas e dependências necessárias, verificar cada lote antes de continuar. Usar alterações transacionais quando apropriado.
7. **Verificar compatibilidade:** testes não destrutivos de permissões; depois fluxos de compra e integração em ambiente de teste apropriado. Confirmar Pix, cartão e n8n antes de declarar a revisão concluída.
8. **Reexecutar o Advisor:** distinguir avisos resolvidos, acessos públicos justificados e riscos pendentes. O `pg_trgm` já foi movido para `extensions`; confirmar que o aviso correspondente desapareceu.

## Critérios para concluir

- Operações sensíveis com autorização efetiva no banco/servidor, não apenas na interface.
- Cliente comum impedido de acessar dados de terceiros ou executar ações administrativas.
- Integrações de servidor autenticadas e funcionando.
- Evidência de testes compatíveis com Pix, cartão e n8n.
- Avisos restantes explicados individualmente; nenhuma garantia absoluta de ausência de ataques.

## Complemento — acessos restantes, autorizado em 03/12/2026

A pedido do usuário, esta etapa foi retomada de forma pontual para ajustar os acessos restantes antes de seus testes. Isso não equivale à conclusão da auditoria global do Supabase.

### Correções deste lote

- `check_cpf_exists` e `check_cpf_available`: execução anônima revogada; exigem sessão não bloqueada e impedem que cliente comum informe outra conta como exclusão. O próprio usuário é a exclusão efetiva; equipe administrativa e servidor mantêm consulta autorizada. A comparação com exclusão nula de `check_cpf_available` foi corrigida.
- `check_email_exists` e `get_product_pair_frequency`: consulta restrita a `adm`, `gerente_geral`, `gerente` ou servidor; execução anônima revogada.
- `can_edit_address`: mantém a regra anterior, mas consulta de cliente limitada à própria conta; equipe/servidor preservados.
- `is_checkout_identity_blocked`: acesso direto restrito ao servidor; continua disponível ao proprietário das funções de criação de pedidos e aos seus triggers internos. Confirmado que `anon` e `authenticated` não têm INSERT direto em `orders`.
- Seis funções que retornam `trigger` deixaram de ter execução direta pública/anônima/autenticada. Nenhum trigger foi removido.
- `create_order` e `create_guest_order` continuam públicas. Agora rejeitam carrinho vazio/inválido, quantidade nula/zero/negativa e variação inexistente, inativa ou de outro produto. A dedução de estoque exige saldo suficiente na própria atualização e aborta toda a transação se faltar saldo. `create_order` impede chamada anônima vinculada a usuário e valida titularidade/validade do cupom pessoal; `create_guest_order` já recusava cupom pessoal.
- `get_donations_report(text)` foi recriada atomicamente sem valor padrão para o período, preservando corpo, grants e assinatura. Isso elimina a ambiguidade com `get_donations_report()`; chamadas com período explícito continuam iguais.
- Edge `actionable-insights`: verifica JWT de usuário, papel e bloqueio antes de usar o cliente privilegiado; mantém chave de servidor como credencial de integração.
- Edge `keep-alive`: GET público apenas para saúde; POST exige JWT de equipe não bloqueada, chave de servidor ou credencial privada do cron. Credencial gerada no Vault, sem exposição ao navegador, validada por `verify_keep_alive_token(text)` acessível somente a `service_role`.
- Cron `keep-alive-warmup` mantido ativo a cada cinco minutos; comando agora chama `ping_edge_functions()`, que obtém a credencial do Vault. Hook periódico e botão manual do painel passam a usar a sessão pelo cliente Supabase.
- Meu Perfil não prossegue com alteração de CPF quando sua verificação falha. Cadastro e recuperação via Supabase Auth não foram modificados neste lote.

### Verificação e limites

- Inventário atual: 12 assinaturas ainda executáveis por `anon` (antes deste lote: 24). São as duas criações de pedido, frete, datas, campanha de pontos e helpers do próprio chamador. Essa contagem não equivale a vulnerabilidades nem substitui a revisão de cada corpo/RLS.
- Testes SQL com papéis simulados passaram: bloqueios anônimos, autorização das consultas de CPF/endereço da própria conta, recusa de consulta em nome de terceiro, recusa de consultas administrativas por cliente comum, validação de credencial privada e consultas de servidor.
- Ambas as assinaturas de doações foram chamadas com sucesso como servidor; a chamada sem argumentos não apresentou mais ambiguidade.
- Carrinho vazio e quantidades negativas/zero foram recusados antes de inserir pedidos. Nenhum pedido, pagamento ou alteração de estoque foi produzido por esses testes SQL. A compra válida e a disputa concorrente de estoque ainda precisam de testes ponta a ponta.
- Testes HTTP sem credenciais retornaram 401 em `keep-alive` e `actionable-insights`; Bearer inválido também retornou 401 em `keep-alive`. Chamada de `keep-alive` com credencial do Vault retornou 200 e `status: done`. Isso não prova o sucesso de cada função aquecida nem o funcionamento dos pagamentos.
- Checagem TypeScript e build de produção passaram. As funções Deno com `@ts-nocheck` não têm cobertura de tipos equivalente ao frontend. O build manteve avisos de tamanho de bundle e dados Browserslist desatualizados, sem erros.
- O usuário relatou recuperação de senha, Pix e resposta n8n funcionando antes deste lote; retestar após as mudanças atuais.
- Checkout visitante/Pix/cartão não foi localizado no frontend deste repositório. Não retirar acesso público dos contratos de checkout sem conferir também seus consumidores externos.
- Funções legadas que referenciam `public.cart_items` continuam sem teste funcional: a tabela não existe e não foi encontrado consumidor atual no código pesquisado. Nenhuma tabela foi criada nem esses caminhos foram declarados corrigidos.
- Preços de frete, benefícios informados pelo checkout, outras Edge Functions, integrações externas e demais avisos do Advisor não receberam auditoria completa neste lote. Não descrever a aplicação como totalmente segura.

### Testes do usuário após este lote

1. Cadastro, login, recuperação de senha e alteração de CPF/endereço no perfil.
2. Carrinho, produto com variação, cupom, frete e pedido visitante/autenticado.
3. Pix, cartão, confirmação de pagamento e e-mails de pedido.
4. Criação/consulta de pedido e resposta no n8n com suas credenciais de servidor.
5. Painel: pedido manual, insights, doações, aquecimento manual e execuções do cron.

## Lote posterior — custos do catálogo no DK - ADM

A leitura direta de `cost_price` foi restringida também para `authenticated`, após adaptação e build do painel. Equipe não bloqueada lê por `admin_products`/`admin_product_variants`; servidor mantém os grants originais. Escritas/RLS e dados cadastrados foram preservados. Checkout e pagamentos não foram alterados neste lote.

Inventário de arquivos/consultas, regras das views, funções de reajuste, verificações e orientações de publicação: [Custos do catálogo — acesso exclusivo de equipe](catalogo-custos-acesso-equipe.md). Publicar o DK - ADM atualizado para substituir as consultas antigas de custos.

## Alinhamento posterior com a loja

A loja informou novos contratos de segurança publicados no projeto compartilhado. O banco atual confirma que `check_cpf_exists` deixou de aceitar clientes comuns; Meu Perfil agora faz apenas validação local de formato e deixa a exclusividade para o trigger de salvamento existente.

A pedido do usuário, n8n está fora do escopo: o ajuste anterior no testador de APIs foi desfeito e a pendência de adaptação de `dispatch-webhook` foi cancelada. Não realizar novas alterações ou testes de reenvio sem autorização explícita.

Nenhum recurso compartilhado foi alterado nesta adaptação. Fontes locais antigas de Edge Functions não devem sobrescrever as versões corrigidas na loja. Cartão permanece bloqueado conforme a restrição atual do usuário; não foi ativado nem testado neste painel. `trigger-integration` (A5) permaneceu intocado.

Evidências, arquivos e limites: [Alinhamento com os contratos da loja](alinhamento-contratos-loja.md).

