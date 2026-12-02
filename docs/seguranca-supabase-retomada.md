# Segurança do Supabase — roteiro de retomada

## Status e limites

- Trabalho pausado a pedido do usuário. Na organização deste documento não foram alteradas permissões, funções, políticas, pagamentos ou integrações.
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
