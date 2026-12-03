# Lote pontual — acesso manual e importação de pontos

## Escopo preservado

E-mail, Pix, n8n, Mercado Pago, cartão, credenciais, regras de pagamento, cron e fontes locais antigas de Edge Functions não foram alterados. Este lote não conclui a auditoria de segurança nem sincroniza funções compartilhadas com a loja.

## Acesso manual — somente frontend

- `src/pages/VerificarAcesso.tsx`: exige `success: true`, seis dígitos e valida o magic link antes de navegar; evita submissões simultâneas nesta tela.
- `src/utils/manualAccessLink.ts`: aceita apenas `/auth/v1/verify` do projeto `jrlozhhvwqfmjtkmvukf`, tipo `magiclink`, com retorno à origem atual em `/meus-pedidos` ou `/auth/callback`, sem query/fragmento no callback.
- `src/pages/dashboard/AdminAcessoManual.tsx`: recusa ausência de sessão e respostas sem confirmação explícita/código válido/expiração futura/senha presente.
- Parâmetros dos endpoints foram preservados. Essas validações não substituem autorização, limite de tentativas ou consumo atômico no backend de OTP. A versão implantada ainda precisa ser comparada com a loja.

## Importação — novo contrato isolado

Criada diretamente no banco compartilhado a RPC `public.admin_set_imported_points(p_user_id uuid, p_expected_points integer, p_new_points integer)`.

- `SECURITY INVOKER`, `search_path` vazio; mantém RLS e privilégios de tabela existentes.
- Execução sem grant para `PUBLIC`/`anon`; grant para `authenticated`/`service_role`. O corpo exige identidade de administrador ou gerente geral não bloqueado, inclusive quando invocado por servidor; não é API de integração.
- Bloqueia a linha, confere saldo esperado e salva saldo/histórico na mesma transação, por cliente. A planilha inteira não é uma única transação.
- Mantém a regra de definir o saldo pelo valor da planilha. Histórico novo registra a diferença como `adjustment`, não o saldo inteiro como bônus. Saldo igual não gera ajuste redundante. Históricos antigos não foram recalculados.
- `src/pages/dashboard/BulkAddPoints.tsx` é o consumidor. Não há fallback de escrita direta se a RPC falhar. Falhas de consulta não são tratadas como saldo zero; saldo concorrente exige nova análise. Valores fracionários ou fora do intervalo integer são recusados.

## Limites

Nenhuma importação positiva, criação de usuário, pedido, cobrança, envio de e-mail ou movimentação de estoque foi executada. Foram conferidos definição/grants da RPC e rejeição sem identidade com alvo nulo. Testes positivos de equipe, concorrência e retorno real do magic link ainda dependem de autorização/ambiente adequado. O build do frontend não comprova execução das Edge Functions nem funcionamento ponta a ponta dos serviços preservados.
