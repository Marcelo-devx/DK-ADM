# DK - ADM — alinhamento com os contratos de segurança da loja

## Escopo

O cliente deste painel e o projeto conectado usam `jrlozhhvwqfmjtkmvukf`, compartilhado com a loja. Nesta etapa foram alterados apenas chamadores de frontend. Nenhum SQL de escrita, Edge Function, secret, trigger, grant ou política foi alterado. `trigger-integration` (A5) permaneceu intocado.

O usuário informou que publicou e testou compras com sucesso na loja. Isso é relato de teste manual, não teste automatizado executado neste painel.

## Confirmado por leitura do banco

- `check_cpf_exists(text, uuid)` recusa clientes comuns e exige serviço/equipe autorizada, com bloqueio verificado no corpo.
- `validate_profile_document_on_save()` existe e seu trigger em `profiles` está habilitado. A definição valida documentos normalizados no salvamento de perfis completos e usa lock transacional. Não foram executadas gravações nem testes de concorrência.
- A assinatura atual de `create_order` aceita o payload do modal administrativo: usuário, itens, endereço, frete, método de pagamento e doação; os demais argumentos têm valores padrão. Preços e frete são calculados no servidor. O modal seleciona um cliente cadastrado, portanto não é fluxo de convidado e não precisa gerar prova de acesso.
- `store_order_access`, `store_email_deliveries`, `store_mp_attempts` e `store_mp_payments` existem, têm RLS habilitado e não concedem acesso direto de tabela para `anon`/`authenticated`. Acesso de serviço existe. Não foram consultados dados dessas tabelas.
- O esquema de `coupons` não possui `expires_at`, `code`, `times_used` ou `max_uses`. As consultas de `ClubDK` examinadas usam a validade de `user_coupons.expires_at` e o nome do cupom; não precisaram de adaptação para esses campos.

## Adaptações neste painel

### Meu Perfil

Arquivo: `src/pages/MyProfile.tsx`.

- Removida a consulta prévia a `check_cpf_exists`.
- Validação local de formato: campo opcional; quando preenchido, 11 ou 14 dígitos, aceitando pontuação usual.
- Identidade obtida da autenticação Supabase no salvamento, não de parâmetro de URL.
- A exclusividade continua sendo validada pelo trigger existente no banco.
- Erros de salvamento são genéricos, sem reproduzir a mensagem interna ou registrar dados pessoais.
- Retorno limitado a `id` para verificar que uma linha foi atualizada.
- Mantida a regra existente de Pix na próxima compra após alteração de dados.

### n8n — fora do escopo por solicitação do usuário

O ajuste anterior no testador de APIs foi desfeito, restaurando `src/pages/dashboard/N8nIntegration.tsx` à versão anterior ao alinhamento. As correções de Meu Perfil foram mantidas. Não fazer novas adaptações ou testes de reenvio n8n sem autorização explícita.

## Fluxos não encontrados no frontend deste painel

Não foram localizados chamadores diretos de `get-order-public`, `finalize_order_payment`, `create_guest_order`, `issue-order-access`, `send-order-email`, `notify-password-change`, `log-integration` ou `process-mercadopago-payment`.

Não existe aqui a página de confirmação/checkout visitante da loja. Não foi criado suporte de prova de convidado em uma rota inexistente. O suporte legado da loja não foi duplicado.

O modal administrativo registra método de pagamento e chama `create_order`; não chama cobrança Mercado Pago. Edição de métodos em pedidos existentes e gestão de credenciais não ativam cobranças por si sós. Nenhum bloqueio de cartão no servidor foi alterado ou revalidado nesta etapa.

## Fontes locais antigas e pendência cancelada

A investigação/adaptação de `dispatch-webhook` foi cancelada a pedido do usuário. Não é necessário obter o contrato da loja para continuar esta tarefa, pois n8n está fora do escopo.

A fonte local de `supabase/functions/dispatch-webhook/index.ts` é anterior às proteções descritas pela loja. Ela não foi usada como evidência da implantação e não foi editada/republicada.

**Não republicar fontes locais antigas de funções compartilhadas.** Antes de qualquer alteração futura autorizada nessas funções, comparar com a versão corrigida da loja. Esta etapa não sincronizou as cópias de backend dos dois repositórios.

## Verificação e publicação

- Checagem TypeScript dos arquivos de frontend alterados inicialmente aprovada; o ajuste do testador n8n foi posteriormente revertido.
- Inspeção estática dos chamadores e consultas de metadados/definições no banco, somente leitura.
- Sem testes HTTP de Edge Functions, sessão real de equipe/cliente, alterações de perfil, pedidos, cobranças, emails, uploads ou estoque.
- Build e publicação não são equivalentes. Publicar o frontend atualizado para disponibilizar a correção de perfil e a reversão do ajuste do testador.
- Permanecem sem verificação funcional o salvamento de perfil, envios de email, concorrência e pagamentos positivos. Não realizar testes de n8n sem autorização explícita.

Esta etapa verifica compatibilidade específica; não conclui a auditoria global nem garante segurança absoluta.
