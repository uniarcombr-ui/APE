# Auditoria da base limpa contra a especificação APE

**Branch auditada:** `feature/meu-vale-pix-base-limpa`  
**Commit-base auditado:** `8e10389d482947b7681f71bea9fc54903c924147`  
**Especificação principal:** `docs/INTEGRACAO_PRODUTOS_APE.md`  
**Especificações funcionais:** `docs/PIX_PREMIO.md` e `docs/SUPER_SENA.md`  
**Status:** auditoria estática inicial; implementação e testes ainda pendentes.

## 1. Escopo documental e exclusão do módulo de eventos

A base limpa recebeu somente os três documentos necessários aos produtos Pix Prêmio e Super Sena:
- `docs/INTEGRACAO_PRODUTOS_APE.md`
- `docs/PIX_PREMIO.md`
- `docs/SUPER_SENA.md`

O documento `docs/EVENTS_PRIZES_INDEPENDENT_QUEUES_DESIGN.md` (529 linhas), encontrado na branch histórica `feature/meu-vale-pix-desenvolvimento`, não foi importado. Ele especificava uma plataforma independente de eventos, com Event/Prize/Queue/Group, operadores, autenticação, banco, pagamentos e regras próprias. Nenhuma dessas entidades ou regras deve ser incorporada à nova base.

A expressão institucional **APE — Assessoria de Promoção e Eventos** permanece porque é o nome da mantenedora. Termos técnicos genéricos como `AuditEvent` e “eventos financeiros” também não representam o módulo de eventos e não devem ser removidos indiscriminadamente.

## 2. Inventário estrutural observado

A árvore da base limpa contém 252 arquivos. Não foram encontrados diretórios, rotas, componentes ou módulos com o domínio de eventos independente.

Estrutura relevante existente:
- Rotas HTTP: 45 arquivos em `src/app/api`.
- Páginas web: 16 arquivos em `src/app`.
- Módulos de domínio: emissão/filas de cupons em `src/modules/benefits` e cliente Asaas em `src/modules/payments`.
- Android: APK Kotlin com WebView, login operacional e ponte de impressão Bluetooth.
- Banco: PostgreSQL/Prisma, migrations históricas, modelos de lojas, cupons, lotes, cobranças, pagamentos, rodadas numéricas, participações, liquidações e saques.

Não foram encontrados serviços, rotas ou telas de produto Super Sena completos na árvore atual. Há modelos e migrations numéricas no Prisma, mas isso não comprova a existência do fluxo funcional de venda, alocação, sorteio, apuração e resgate.

## 3. Divergências críticas — Pix Prêmio

### 3.1 Emissão e pagamento
A especificação exige título de R$ 5,00, com emissão somente após confirmação efetiva de Pix pelo Mercado Pago ou confirmação explícita de dinheiro em espécie pelo cambista.

A rota atual `POST /api/cashier/coupons` aceita `purchaseAmountCents` variável (mínimo de R$ 1,00) e chama diretamente `issueCoupon`. O fluxo observado não comprova a exigência de pagamento confirmado pelo Mercado Pago antes da emissão. Não foi encontrado cliente/API Mercado Pago nos módulos da base limpa.

### 3.2 Fila e grupo
A implementação atual possui fila global e um grupo/lote global em formação, o que é compatível com a fronteira global do Pix Prêmio. Entretanto, `CouponDrawConfig` permite configurar tamanho e quantidade de ganhadores; a especificação atual determina 200 títulos confirmados e um único ganhador. A configuração atual e os snapshots precisam ser alinhados sem reescrever histórico.

### 3.3 Distribuição e cálculo do prêmio
O serviço `issue-coupon.ts` calcula o fundo a partir de `platformFeeCents`, destina zero à plataforma na fórmula do lote e reserva uma parcela para a banca. A especificação atual do Pix Prêmio define preço fixo de R$ 5,00 e distribuição 50% prêmio, 30% plataforma e 20% cambista. A regra atual de cálculo não corresponde à especificação.

### 3.4 Prazo e modalidade de prêmio
O código atual usa prazo de 30 dias, contempla `GOODS` e permite `STORE_EXPIRED_CLAIM`. A especificação atual do Pix Prêmio define prazo de 7 dias, prêmio em dinheiro resgatado pelo ganhador via Pix e destinação do prêmio expirado à plataforma. Os fluxos antigos de mercadoria/saque da loja não devem ser tratados como regras atuais do Pix Prêmio.

### 3.5 Fechamento e cobrança
O código atual cria `StoreBilling` por loja, a partir de `platformFeeCents`, e gera cobrança estática pelo Asaas. A especificação define fechamento individual por cambista/login às 18h, cobrança do valor bruto integral das vendas em dinheiro, crédito de comissão de 20% na carteira única e bloqueio/liberação por produto. É necessário implementar esse fluxo sem confundir cobrança de loja, venda Pix, repasse em espécie e comissão.

### 3.6 Provedores
O cliente Asaas existe e contém operações de cobrança estática e transferência. O webhook Asaas de entrada encontrado confirma `StoreBilling`, não compras de títulos Pix Prêmio. O fluxo de compra pelo Mercado Pago está ausente na base auditada. A transferência de prêmio via Asaas existe em serviço, mas está acoplada a modalidades antigas de resgate e precisa ser reduzida/alinhada à regra atual.

## 4. Divergências críticas — Super Sena

- O Prisma contém `Round`, `NumericPurchaseIntent`, `PurchaseParticipation` e `NumericParticipationLine`, além de migrations de jogo numérico.
- A árvore atual não contém rotas ou serviços dedicados para venda de título Super Sena, alocação de rodada, sorteio de 15 em 15 minutos, apuração das cinco categorias ou pagamento do prêmio.
- O worker atual executa reconciliação Asaas e manutenção da fila de cupons; não agenda 96 sorteios numéricos por dia nem o fechamento financeiro diário às 18h.
- A migration de remoção da categoria Unidade registra defaults antigos de multiplicadores (20×, 200×, 2.000×, 20.000×, 200.000×), enquanto a especificação atual define 10×, 100×, 1.000×, 10.000× e 100.000×. O snapshot de regra e os defaults precisam ser auditados antes de qualquer emissão.
- Não foi encontrado cliente Mercado Pago para o fluxo de recebimento do Super Sena.

## 5. Divergências da integração comum

A especificação exige:
- Um único login de cambista para os dois produtos e várias maquininhas.
- Uma carteira consolidada e um único fluxo de saque.
- Fechamentos, cobranças, comissões e bloqueios separados por produto.
- Comissão e lançamentos com origem do produto, fechamento e cobrança.
- Fechamento automático individual às 18h, com quitação integral, confirmação manual administrativa quando o recebimento for presencial e desbloqueio idempotente.

A base possui usuários CASHIER vinculados a Store, `LedgerEntry`, `CashierCommission`, `CashierSettlement` e `Withdrawal`, mas o modelo atual de comissão está ligado a Purchase e o modelo de fechamento não identifica explicitamente o produto de origem. A existência desses modelos não comprova que a carteira compartilhada e os dois fluxos de produto estejam integrados.

## 6. Interface e APK

- A interface web atual do cambista está centrada em emissão e consulta de cupons.
- A página `/player` redireciona para `/login`; não há área online Super Sena implementada nessa base.
- O APK inicia no login exclusivo CASHIER e permite navegação operacional restrita ao fluxo de cupons. Não apresenta a tela inicial com os dois produtos descrita na especificação.
- A identidade e URLs do APK ainda usam Meu Vale Pix; devem ser alinhadas à marca APE e ao produto Pix Prêmio sem quebrar a ponte Bluetooth já existente.

## 7. Sequência de implementação recomendada

1. Congelar e registrar snapshots/histórico do estado atual; não remover migrations aplicadas nem apagar dados históricos.
2. Alinhar nomenclatura, documentação técnica e fronteiras de domínio.
3. Implementar o checkout Pix Prêmio via Mercado Pago e o fluxo CASH, garantindo emissão somente após confirmação.
4. Ajustar Pix Prêmio para R$ 5,00, distribuição 50/30/20, grupo global de 200 títulos/um ganhador e resgate em até 7 dias via Asaas.
5. Implementar os fluxos completos do Super Sena: venda unitária de R$ 5,00, número automático de seis dígitos, cinco categorias e multiplicadores vigentes, rodadas a cada 15 minutos, apuração e resgate.
6. Implementar o domínio financeiro comum: cambista, carteira única, ledger com origem por produto, fechamentos às 18h, cobranças por produto, bloqueios independentes e saque consolidado.
7. Unificar a navegação web e a tela inicial do APK para Pix Prêmio e Super Sena, preservando impressão Bluetooth.
8. Criar testes unitários, de rota, concorrência, integração PostgreSQL, webhooks e reconciliação; validar Prisma, TypeScript, lint e build.

## 8. Restrições operacionais

Esta auditoria foi feita por leitura estática dos arquivos e da árvore Git. Não foram executados testes locais, migrations, deploy, alterações em banco, pagamentos reais ou geração de APK. Nenhuma dessas operações deve ocorrer sem autorização expressa.

A especificação funcional orienta o comportamento desejado, mas cada alteração deve ser implementada com testes e preservação de histórico. Onde código e documento divergem, não se deve presumir que a implementação atual esteja correta.
