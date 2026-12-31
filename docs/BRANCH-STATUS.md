# Estado do projeto — APE

**Atualizado em:** 2026-12-31  
**Repositório:** `uniarcombr-ui/APE`  
**Branch autorizada:** `feature/meu-vale-pix-desenvolvimento`

## Direção aprovada

A APE é uma única plataforma com dois produtos: **Pix Prêmio** e **Super Sena**.

As únicas diferenças entre os produtos são as regras de emissão/numeração, sorteio e cálculo/apuração dos prêmios:
- **Pix Prêmio:** um sorteio por grupo, com exatamente um ganhador.
- **Super Sena:** sorteio numérico que pode contemplar vários ganhadores nas categorias dezena, centena, milhar, quina e sena.

Todo o restante é comum e deve existir uma única vez: autenticação, cadastros, compra e pagamento dos títulos, confirmação, resgate dos prêmios por leitura do QR Code e informação da chave Pix, transferências, comissão de 20% do cambista, fechamento, cobrança, bloqueio, carteira consolidada, saque, administração, segurança, auditoria e conciliação.

## Regras financeiras comuns

- Pagamento/compra dos títulos: Mercado Pago, provisoriamente.
- Toda transferência de saída, incluindo prêmio de qualquer produto e saque da carteira do cambista: Asaas, provisoriamente.
- A divisão Mercado Pago/Asaas é temporária, até que a APE encontre um único provedor que atenda aos dois fluxos. A arquitetura deve permitir a substituição por adaptadores sem reconstruir os módulos de negócio.
- Comissão do cambista: 20% nos dois produtos.
- Um único fechamento diário por cambista/login, às 18h de Brasília, consolidando vendas dos dois produtos.
- Uma única cobrança de repasse por cambista e por fechamento, pelo total bruto das vendas CASH, sem desconto da comissão.
- Uma única carteira por cambista e um único fluxo de saque sobre o saldo disponível consolidado.
- A quitação da cobrança libera a comissão e remove o bloqueio financeiro dos dois produtos para aquele login.
- Venda CASH significa dinheiro recebido pelo cambista na compra do título; prêmio nunca é pago em espécie.

## Banco novo e limpeza

A implantação será feita com banco novo e vazio. Não haverá importação de usuários, lojas, vendas, títulos, sorteios, resultados, prêmios, saldos, comissões, cobranças ou pagamentos de sistemas anteriores. Não manter modelos, campos, rotas, serviços, enums ou compatibilidade apenas para preservar esses dados. Manter somente os registros que a própria APE gerar depois da implantação.

Os documentos em `docs/originais/` permanecem como material de origem, não como fonte de compatibilidade operacional. As especificações ativas são `ARCHITECTURE.md`, `docs/INTEGRACAO_PRODUTOS_APE.md`, `docs/PIX_PREMIO.md` e `docs/SUPER_SENA.md`.

## Auditoria do código — lacunas identificadas

1. **Fechamento:** `automatic-cashier-settlement.ts` e o worker chamam funções específicas de Super Sena. O fechamento precisa ser consolidado para ambos os produtos em uma única rotina por cambista.
2. **Comissão/carteira:** a confirmação de compra Pix do Pix Prêmio agora cria `CashierCommission` de 20% ligado à `Purchase` (commit `a2193d7`), permitindo que a apuração comum considere essa comissão. Porém, a rota de venda CASH `POST /api/cashier/coupons` ainda chama `issueCoupon` diretamente, sem `Purchase` canônica nem comissão integrada. Substituir esse caminho pela compra canônica usada no restante da plataforma.
3. **Cobrança de repasse:** o serviço atual grava `productCode=SUPER_SENA` e cria/reconcilia a cobrança pelo caminho específico desse produto. Deve haver uma única cobrança e quitação por fechamento consolidado.
4. **Resgate de prêmios:** o fluxo Pix Prêmio usa `CouponPayout`/`CouponPayoutTransferAttempt` com transferência Asaas. O Super Sena mantém `PrizePaymentRequest`/`PrizePaymentBatch`, além de uma rota de confirmação manual administrativa. O webhook de transferência Asaas auditado processa as tentativas de `CouponPayoutTransferAttempt`, não o fluxo numérico. Esses caminhos precisam convergir para um único serviço de transferência de prêmio, preservando apenas as regras de cálculo/eligibilidade de cada produto.
5. **Crédito de prêmios:** `settleNumericRoundPrizes` ainda credita prêmio de compra online em `LedgerEntry`, em vez de conduzir todo ganhador pelo resgate Pix comum. Corrigir para que todos os prêmios sejam solicitados pelo QR Code do título e pagos por transferência validada.
6. **Código legado:** permanecem módulos e rotas de benefícios/loja, resgate em mercadoria, pagamento manual e estruturas antigas de loja. Auditar dependências e remover os caminhos que não fazem parte das regras atuais; não preservá-los por causa de histórico que não será importado.

Esses itens descrevem o estado auditado do código e não são novas regras de produto. A implementação ainda não está concluída.

## Validação e limites de entrega

- A CI #228 validou o commit `e51ddc8`, não as alterações posteriores. Consultar a CI vinculada ao HEAD atual antes de declarar validação.
- A validação deve abranger Prisma, TypeScript, testes, lint, PostgreSQL descartável e build web.
- Não gerar nem empacotar APK até a implementação e auditoria estarem concluídas e haver autorização expressa.
- Não fazer merge em `main`, release ou deploy sem autorização expressa.
- Não ativar transferências ou cobranças reais nem alterar credenciais sem autorização operacional expressa.
