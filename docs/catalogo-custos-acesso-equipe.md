# Custos do catálogo — acesso exclusivo de equipe

## Escopo

Projeto Supabase `jrlozhhvwqfmjtkmvukf`, compartilhado pelo DK - ADM e pela loja. Este lote protege somente a leitura dos custos do catálogo e adapta o painel. Não altera checkout, frete, Pix, cartão, webhooks ou n8n.

As definições e permissões foram consultadas diretamente no banco; migrations históricas não foram usadas como estado atual. No início deste lote, `anon` já não podia selecionar `cost_price`, mas `authenticated` ainda tinha SELECT de tabela, incluindo custos. As outras colunas continuavam disponíveis por grants de coluna para visitantes.

## Contrato de acesso

- `products` e `product_variants`: leituras diretas de navegador devem listar campos explícitos sem `cost_price`, inclusive em relações, filtros e ordenação. INSERT/UPDATE/DELETE existentes e suas políticas RLS são preservados.
- `admin_products` e `admin_product_variants`: views somente de leitura, com os mesmos campos das respectivas tabelas. Autorização no banco para `adm`, `gerente_geral`, `gerente` e `logistica`, com sessão válida e conta não bloqueada, ou `service_role`. Clientes comuns recebem zero linhas; visitantes não têm grants de acesso às views.
- As views são de proprietário (`postgres`), com `security_barrier=true`, pois precisam ler a coluna que o papel de navegador não pode selecionar diretamente. A autorização explícita faz parte de seu contrato; não remover a condição nem conceder escrita. Views não suportam RLS como tabelas. Esse desenho pode gerar aviso de view SECURITY DEFINER no Advisor: o aviso exige revisar esta autorização, não habilitar `security_invoker=true` indiscriminadamente, pois isso impediria a leitura de custos pela equipe.
- `service_role` continua com seus grants originais nas tabelas, exclusivamente no servidor.
- O cadastro de produto retorna apenas `id`; os custos são recarregados pela consulta administrativa após a gravação. Os consumidores do resultado do cadastro usam somente esse ID.
- As views usam as relações inferidas das tabelas originais. Aliases `variants`, `products` e `product_variants` foram preservados nos resultados para não mudar os componentes consumidores.

## Arquivos e consultas afetados

| Arquivo | Consulta preparada para a restrição |
| --- | --- |
| `src/hooks/useProductData.ts` | `fetchProducts`: `admin_products.select('*', variants:admin_product_variants(...cost_price...))`; subcategorias e composição de kits mantidas. Cadastro em `products.insert(...).select('id')` em vez de retorno completo. |
| `src/components/dashboard/product-form.tsx` | `handleCloneProduct`: variantes completas via `admin_product_variants.select('*')`. |
| `src/components/dashboard/ProductVariantManager.tsx` | Consulta `productVariants`: `admin_product_variants.select('*, flavors(name)')`; INSERT/UPDATE nas tabelas originais. |
| `src/components/dashboard/ProductVariantViewer.tsx` | `fetchVariants`: `admin_product_variants.select('*, flavors(name)')`. |
| `src/components/dashboard/OrderItemsEditor.tsx` | `searchProducts`: produtos e variantes com custo via views; consulta isolada de preço Pix/cartão continua sem custo nas tabelas. |
| `src/components/dashboard/SupplierOrderReceiveModal.tsx` | `fetchSupplierOrderItems`: relações `products:admin_products(name,cost_price)` e `product_variants:admin_product_variants(cost_price,...,flavors(name))`. |
| `src/pages/dashboard/Dashboard.tsx` | Consulta financeira/valor de estoque com custo de produto e variantes via views; consulta de estoque crítico sem custo permanece na tabela. |
| `src/pages/dashboard/PriceManagement.tsx` | `priceManagementProducts`: `admin_products` com relação `product_variants:admin_product_variants`; atualizações de preços e leitura de preços sem custo permanecem nas tabelas. |
| `src/pages/dashboard/Orders.tsx` | Exportação selecionada e exportação por período: oito consultas `id,cost_price` de produtos, variantes e componentes de kits passam a views. |
| `src/pages/dashboard/SupplierOrders.tsx` | Seleção de itens com custo via views e relação `products:admin_products!inner`; consulta de custo atual para cálculo de CMP via views. Gravações de estoque/custo permanecem nas tabelas originais. |
| `src/pages/dashboard/supplier-orders.tsx` | Página alternativa existente: produtos/variantes e consulta de CMP via views; gravações originais preservadas. |
| `src/pages/ProductDetail.tsx` | Detalhe público deste repositório: produtos e variantes com lista explícita de todas as colunas atuais exceto `cost_price`; não usa views administrativas. |

Exportações de produtos, comboboxes, prévia de estoque baixo e formulários de compra que recebem os dados de `useProductData` continuam recebendo os custos autorizados. Não foram alteradas suas fórmulas, tipos de custo ou valores cadastrados.

### Consultas auditadas e não alteradas

Consultas explícitas sem custos não dependem do SELECT de `cost_price`: `BuyerPurchaseHistory`, `ClientDetailsModal`, `CreateOrderModal`, `OrderDetailModal`, composição de promoções (`PromotionComposition` e `promotion-form/CompositionTab`), `SupplierOrderDetailModal`, auditoria de produtos, pedidos pendentes, reviews e seleção de produtos para popups. Retornos completos de outras tabelas, como `supplier_orders`, `promotions` e `order_items`, não são retornos de `products`/`product_variants`.

O único retorno completo de INSERT/UPDATE dessas duas tabelas encontrado no frontend foi o cadastro em `useProductData`, agora limitado ao ID. Escritas por variável em `PriceManagement` e escritas diretas de produtos/variantes não solicitam representação completa.

## Funções existentes de custos e reajuste

- `preview_catalog_exchange_adjustment()` e `apply_catalog_exchange_adjustment(numeric,numeric,text)` eram SECURITY INVOKER e dependiam do SELECT direto de custos. Passam a SECURITY DEFINER, mantendo `search_path=''`, a exigência de sessão `adm`/`gerente_geral`, validação de cotações, fingerprint, locks e lógica de reajuste. Acrescentada recusa explícita de conta bloqueada. Assinaturas e grants de EXECUTE preservados; clientes comuns continuam recusados.
- `bulk_update_variant_prices(bigint,numeric,numeric,numeric)` já era SECURITY DEFINER, com autorização administrativa. Corpo de reajuste e grants preservados; acrescentada recusa de conta bloqueada.
- As duas assinaturas de `get_analytics_summary` já eram SECURITY DEFINER, restritas a `adm`, `gerente_geral` e `gerente`; mantidas as fórmulas e acrescentada recusa de conta bloqueada. Ambiguidades históricas entre valores padrão das assinaturas não foram alteradas neste lote; chamadas devem informar a assinatura pretendida.
- `get_metaflow_insights()` já valida papel/conta e usa SECURITY DEFINER; não foi alterada.
- `admin_save_order_items` não retorna linhas inteiras de produtos; seu contrato não foi alterado.
- Integrações no código examinado usam cliente de servidor. `catalog-api` verifica usuário/papel administrativo; `n8n-list-products` e `n8n-webhook` validam segredo. Nenhuma Edge Function foi editada ou reimplantada por este lote; essa inspeção não é auditoria completa nem comprova cada implantação.

## Publicação e testes manuais

Publicar a versão atualizada do DK - ADM. Uma versão antiga que ainda faça `select('*')` ou leia custos diretamente nas tabelas vai falhar após a restrição de `authenticated`; não voltar a conceder SELECT da tabela inteira para contornar esse erro.

A loja já informou que usa campos explícitos sem custo; esses grants, nomes de tabelas, relacionamentos, preços de venda e contratos de checkout permanecem iguais. Se surgir outro consumidor externo que lê custo com JWT de usuário, ele precisa usar o acesso administrativo autorizado; integração com `service_role` não precisa migrar.

Retestar com conta de equipe: listagem, edição e clonagem de produto, criação/edição de variantes, dashboard financeiro, exportações de pedidos/produtos, compras de fornecedor e recebimento/CMP. Conferir a prévia de reajuste sem confirmar o reajuste só para testar. A execução efetiva de reajuste e o recebimento alteram dados e não foram realizados automaticamente.

Com visitante e cliente comum: catálogo e variantes devem continuar carregando sem custo; SELECT direto de `cost_price` deve ser negado; views administrativas devem negar acesso ao visitante ou retornar zero linhas ao cliente comum.

## Verificações executadas

- TypeScript sem erros e build de produção aprovado antes de restringir `authenticated`. Permaneceram avisos de bundle grande, configuração pnpm ignorada e dados Browserslist antigos; não foram tratados como erros nem alterados neste lote.
- Grants finais confirmados nas duas tabelas: SELECT de custo negado a `anon` e `authenticated`, permitido a `service_role`; INSERT/UPDATE de custos para `authenticated` mantidos sob as políticas RLS existentes. A política de conta bloqueada foi confirmada como RESTRICTIVE.
- Testes SQL com papéis/identidades simulados no banco passaram para um usuário real de cada papel `adm`, `gerente_geral`, `gerente`, `logistica` e `user`. Os quatro papéis de equipe receberam o catálogo completo pelas views; cliente comum recebeu zero linhas. Nenhum dado pessoal ou valor de custo foi retornado no relatório dos testes.
- SELECT direto de custos, SELECT completo, conversão de linha inteira para JSON e filtros/ordenação por custo foram negados ao papel `authenticated`, inclusive para equipe, que deve usar as views.
- Prévia de reajuste passou para administrador e gerente geral após a revogação de SELECT direto; cotações inválidas foram recusadas antes dos locks e das atualizações. Cliente comum não pôde consultar prévia, aplicar reajuste, chamar atualização de custos em lote nem consultar os RPCs financeiros examinados.
- INSERT de produto e variação com RETURNING `id` e UPDATE de custo/estoque foram somente planejados com EXPLAIN, **sem ANALYZE**, para administrador, gerente geral e logística. Nenhuma dessas gravações foi executada. Isso verifica permissões/planejamento, não substitui o teste funcional de cadastro, triggers ou recebimento real.
- Contratos públicos de produtos e variantes com campos sem custo responderam HTTP 200 em consultas com `limit=0`. SELECT anônimo de custo respondeu 401/42501.
- Relações das novas views com variantes, sabores, subcategorias, kits, itens de fornecedor e produto `!inner` foram reconhecidas pela API em consultas vazias: não ocorreu erro de relacionamento ausente; o visitante recebeu 401/42501 por falta de permissão nas views. Isso não é teste de dados relacionados pelo navegador com JWT de equipe.
- Servidor manteve leitura direta de custos e leitura completa pelas views. Nenhum pedido, cobrança, custo cadastrado ou estoque foi criado/alterado pelos testes. Contas bloqueadas não foram criadas para testar; o bloqueio foi conferido nas definições.

## Limites

Este lote não conclui a auditoria global do Supabase, não remove todos os avisos do Advisor e não garante segurança absoluta. Valores já obtidos antes da restrição não podem ser retirados de caches ou de quem os recebeu. Não gerar pedidos, cobranças ou mutações de estoque para verificação sem autorização.
