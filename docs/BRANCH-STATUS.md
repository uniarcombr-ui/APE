## Premissa fundamental do projeto — leitura obrigatória

**A APE está sendo desenvolvida do zero. A plataforma nunca operou, nunca entrou em produção e será conectada a um banco de dados novo e vazio. Não existe histórico operacional anterior da APE nem dados de produtos, títulos, vendas, sorteios, prêmios, pagamentos, comissões, carteiras ou liquidações a preservar ou importar.**

**É proibido criar ou manter lógica de compatibilidade, migração de legado, snapshots históricos, créditos históricos, exceções ou mecanismos de preservação para dados que não existem.** Não inventar cenários de operação anterior. Implementar diretamente as regras atuais aprovadas, com schema e migrações adequados à instalação inicial em banco vazio. Testes devem criar seus próprios dados descartáveis; não devem simular uma base histórica inexistente como requisito de compatibilidade.

Essa premissa não impede que a APE registre seus próprios dados operacionais e de auditoria depois que entrar em funcionamento. Esses registros futuros devem seguir as regras atuais e não justificam compatibilidade com um passado fictício.

---

# Estado do projeto — APE

**Atualizado em:** 2027-01-01  
**Repositório:** `uniarcombr-ui/APE`  
**Branch autorizada:** `feature/meu-vale-pix-desenvolvimento`

## 1. Direção arquitetural aprovada

A APE é uma única plataforma com dois produtos: **Pix Prêmio** e **Super Sena**.

As únicas diferenças entre os produtos são:
- regras de emissão e identificação dos títulos;
- numeração e modalidade de sorteio;
- cálculo, apuração e elegibilidade dos prêmios.

**Pix Prêmio:** títulos entram em uma fila e grupo global; cada grupo fechado realiza um sorteio que seleciona a quantidade de ganhadores definida no snapshot do grupo. O Administrador Geral configura, para os próximos grupos, o tamanho do grupo e a quantidade de ganhadores (de 1 até o tamanho do grupo); o padrão inicial é um ganhador. Alterações não modificam o grupo já em andamento.

**Super Sena:** títulos numéricos participam de rodadas; um sorteio pode contemplar vários ganhadores nas categorias dezena, centena, milhar, quina e sena.

Todo o restante é compartilhado e deve existir uma única vez: autenticação, cadastros, compra, pagamentos, confirmação, resgate dos prêmios por QR Code e chave Pix, transferências, comissão, fechamento, cobrança, bloqueio, carteira, saque, administração, segurança, auditoria e conciliação.

Não duplicar APIs, serviços, workers, integrações, carteiras, rotinas financeiras, telas administrativas ou estruturas de dados apenas porque existem dois produtos. A origem do movimento deve ser identificada por produto para relatórios e auditoria, mas não pode gerar fluxos financeiros separados.

## 2. Regras financeiras comuns

- Comissão do cambista: **20% nos dois produtos**.
- Um único fechamento financeiro diário por cambista/login, às **18h**, horário de Brasília (`America/Sao_Paulo`), consolidando as vendas dos dois produtos.
- Uma única cobrança de repasse por cambista e por fechamento, pelo valor bruto das vendas CASH do período, sem descontar a comissão.
- A quitação da cobrança libera a comissão correspondente e remove o bloqueio financeiro dos dois produtos para aquele login.
- Uma única carteira digital consolidada por cambista, somando as comissões disponíveis dos dois produtos.
- Um único fluxo de saque via Pix sobre o saldo disponível consolidado.
- Venda CASH significa dinheiro recebido pelo cambista na compra de um título. Prêmio nunca é pago em espécie.
- Não permitir baixa parcial do repasse.
- O meio principal de quitação é a cobrança Pix gerada automaticamente após o fechamento, com QR Code e código copia e cola disponíveis na área do cambista/maquininha.
- Se o cambista arrecadou vendas em espécie, pode quitar a mesma cobrança presencialmente em dinheiro. O Administrador Geral deve ter opção explícita de confirmar o recebimento integral em espécie e dar baixa manual na pendência, com identificação do administrador e registro de auditoria. Essa confirmação não cria outra cobrança nem permite baixa parcial.
- A emissão de QR Code, isoladamente, nunca confirma pagamento. Confirmações financeiras devem ser validadas no servidor, com consulta/webhook canônico, idempotência e conciliação.

## 3. Provedores e integração

Configuração operacional atualmente documentada, sujeita à substituição futura:
- **Entrada/pagamento de títulos:** Mercado Pago.
- **Saída/transferências:** Asaas, incluindo resgate de prêmios dos dois produtos e saque da carteira do cambista.

A arquitetura deve isolar os provedores atrás de adaptadores/contratos substituíveis. Uma eventual adoção de um único provedor deve exigir decisão operacional expressa, mas não deve exigir reescrever os módulos de negócio.

## 4. Banco novo e política de limpeza

A implantação será feita com banco novo e vazio. Não haverá importação de usuários, lojas, vendas, títulos, sorteios, resultados, prêmios, saldos, comissões, cobranças ou pagamentos de sistemas anteriores.

Portanto:
- não manter modelos, campos, enums, rotas, serviços, componentes, migrations ou compatibilidade apenas para preservar dados de sistemas anteriores;
- remover código obsoleto de funcionalidades que não fazem parte das regras atuais;
- não manter rotas artificialmente bloqueadas, componentes escondidos ou serviços sem uso como substituto da remoção;
- manter histórico e auditoria gerados pela própria APE após sua implantação;
- preservar intactos os documentos de origem em `docs/originais/`.

A remoção deve ser feita após mapear dependências e testes, para não apagar estruturas ainda utilizadas por funcionalidades válidas.

## 5. Auditoria do código — estado encontrado

### 5.1 Fechamento e cobrança

- `processDueCashierClosures` em `src/modules/automatic-cashier-settlement.ts` agora usa identidade APE, busca o fechamento anterior por cambista sem filtro de produto e cria uma cobrança consolidada por fechamento.
- `calculateCashierSettlement` agrega compras confirmadas dos dois produtos por `cashierId`, sem filtro de `productCode`; o detalhe de vendas permanece rastreável pela compra.
- APIs de cobrança, confirmação administrativa e histórico foram retiradas dos filtros Super Sena; a resposta usa `financiallyBlocked`.
- A consolidação ainda precisa ser validada por testes PostgreSQL, inclusive concorrência entre venda, fechamento e quitação. Campos legados de jogos/prêmios no modelo de fechamento continuam pendentes de revisão.

### 5.2 Compras e comissão

- A confirmação de compra Pix do Pix Prêmio em `src/modules/payments/confirm-payment.ts` foi ajustada para registrar uma comissão de 20% em `CashierCommission`, vinculada à `Purchase` canônica.
- O teste `src/modules/payments/confirm-pix-premio.test.ts` foi ajustado para verificar esse lançamento.
- Alteração registrada no commit `a2193d71e2eeccc489062c216733128e3e70de14`; teste ajustado no commit `cdb4d37efefb2c378fc4ee7e51630ebf201a03fd`.
- A venda CASH do Pix Prêmio em `POST /api/cashier/coupons` foi migrada para `createCashPixPremioPurchase`, que cria `Purchase` canônica, emite o título na mesma transação, vincula comissão de 20% e registra auditoria, com chave de idempotência compartilhada.
- A compra numérica do Super Sena também registra comissão de 20% para CASH e consulta qualquer cobrança pendente do cambista, sem filtro de produto.
- Os dois caminhos ainda são serviços de domínio distintos porque a emissão/participação e as regras dos títulos são diferentes. A camada financeira comum precisa garantir consolidação sem duplicar carteira, fechamento ou repasse.

### 5.3 Carteira e saque

- O domínio deve manter uma carteira por cambista, com créditos de comissão dos dois produtos.
- Os créditos devem ser rastreáveis por produto e fechamento, mas o saldo disponível e a solicitação de saque são consolidados.
- O saque deve utilizar o fluxo comum de transferência de saída, com reserva transacional do saldo, idempotência, confirmação canônica do provedor e liberação segura em caso de falha/rejeição.
- **Correção necessária:** remover filtros e dependências de produto das operações de carteira/saque quando não representarem uma regra legítima de relatório.

### 5.4 Resgate e pagamento de prêmios

- Pix Prêmio utiliza atualmente `CouponPayout` e `CouponPayoutTransferAttempt`, com transferência Asaas.
- Super Sena utiliza `PrizePaymentRequest` e `PrizePaymentBatch`. A árvore atual **não contém** a rota `src/app/api/admin/prizes/[lineId]/payout/route.ts`; a página administrativa ativa usa `AdminPrizePayout`, que é somente de acompanhamento.
- O webhook Asaas em `src/app/api/payments/asaas/transfers/webhook/route.ts` processa os dois modelos em ramificações separadas: `CouponPayoutTransferAttempt` para cupons Pix Prêmio e `PrizePaymentBatch`/`PrizePaymentRequest` para prêmios numéricos. O endpoint é compartilhado, mas o ciclo de vida ainda não é unificado em um único serviço/modelo.
- `src/modules/rounds/settle-numeric-round-prizes.ts` calcula e persiste a obrigação de prêmio em `NumericParticipationLine.prizeCents`; o próprio comentário e o fluxo confirmam que não credita carteira nem marca como pago. O resgate/transferência posterior continua separado e deve ser integrado ao fluxo comum.
- A interface `src/components/admin/admin-payment-requests.tsx` ainda apresenta confirmação manual de pagamento de prêmio para itens `RECIBO`; a confirmação de saque de carteira é uma ação distinta e não deve ser removida sem substituir o fluxo de saque.
- **Correção necessária:** unificar o ciclo de vida do resgate e transferência de prêmio. A regra de cálculo e elegibilidade continua própria de cada produto; QR Code, chave Pix, validação, solicitação de transferência, webhook, conciliação, idempotência e estados de pagamento são comuns. Remover a confirmação manual de prêmio depois de substituí-la por transferência real validada pelo servidor. Preservar as ações administrativas legítimas de gestão da carteira.

### 5.5 Código legado e funcionalidades fora do escopo

A árvore ainda contém componentes e rotas de benefícios/loja, histórico de cupom de loja, reivindicação de cupom expirado, resgate de mercadoria, pagamento manual e estruturas antigas de loja.

Itens encontrados na interface incluem:
- `src/components/admin/admin-benefits-overview.tsx`;
- `src/components/admin/admin-store-manager.tsx`;
- `src/components/admin/admin-unpaid-prize-dashboard.tsx`;
- `src/components/store/store-coupon-history.tsx`;
- `src/components/store/store-expired-coupon-claims.tsx`;
- `src/components/cashier/cashier-coupon-form.tsx`.

A existência desses arquivos não basta, por si só, para removê-los: é necessário mapear imports, rotas, modelos, enums, testes e dependências. Remover integralmente o que for exclusivo de funções antigas e não pertence aos dois produtos atuais. Não deixar telas escondidas ou rotas 410 como substituto da limpeza.

## 6. Interface da maquininha e área do cambista

A interface deve representar uma única operação:
- tela inicial com APE, SUPER SENA, PIX PRÊMIO e MENU DO CAMBISTA;
- cada produto mantém apenas a tela de venda/numeração que suas regras exigem;
- ambos usam os mesmos controles de pagamento, confirmação, bloqueio e impressão, adaptando somente os dados do título;
- o grupo global Pix Prêmio mantém snapshot de tamanho e quantidade configurável de ganhadores; o padrão inicial é um, sem impedir configuração de múltiplos ganhadores;
- o menu do cambista apresenta uma carteira, um histórico de fechamento consolidado, uma lista de cobranças e uma ação de saque;
- estado financeiro e bloqueio são únicos para o login e devem refletir em todas as maquininhas vinculadas ao mesmo cambista.

**Atualização da integração Pix Prêmio (31/12/2026):**
- `CashierWorkspace` agora abre o fluxo Pix Prêmio com escolha explícita de pagamento **PIX** ou **DINHEIRO**, mantendo a navegação de retorno na mesma tela operacional.
- A modalidade PIX utiliza a rota canônica de compra Pix Prêmio, apresenta a cobrança do Mercado Pago, consulta o estado da compra e aguarda confirmação do servidor antes de apresentar o título.
- A modalidade DINHEIRO utiliza a compra CASH canônica e consulta o preço global configurado pelo Administrador Geral; o cliente não pode enviar nem alterar o valor cobrado.
- O modelo `Coupon` passou a persistir `numberInBatch`, com unicidade por grupo. A alocação sequencial usa o próximo espaço do grupo global, e as rotas de emissão/consulta expõem número do grupo e número da sorte com zeros à esquerda.
- A impressão do Pix Prêmio agora chama o método Android `imprimirTituloPixPremioJson`, que já existe no APK e utiliza o renderizador específico do Título de Capitalização.
- O estado de confirmação Pix expõe o código do título somente ao cambista autenticado que criou a compra. O título é carregado após confirmação efetiva; a impressão não é usada como prova de pagamento.
- A configuração global de sorteio do Pix Prêmio é editável pelo Administrador Geral: `batchSize` e `winnersPerBatch`, com validação de 1 até o tamanho do grupo. A alteração vale para grupos futuros; cada grupo mantém o snapshot de tamanho e quantidade de ganhadores definido na criação.
- O formulário administrativo informa que os 50% da arrecadação destinados ao prêmio são divididos igualmente entre os ganhadores sorteados. A configuração inicial usa um ganhador, mas não é uma regra fixa.
- A migração `20261231020000_coupon_lucky_number` preenche números existentes de forma determinística e cria a chave única por grupo.

A alteração foi implementada no código e está aguardando validação completa da CI (TypeScript, testes, lint, migrações, integração PostgreSQL e build). Não considerar o fluxo aprovado antes de todos os jobs terminarem com sucesso.

## 7. Documento oficial único da plataforma

Este arquivo, `docs/BRANCH-STATUS.md`, é o **único documento oficial de acompanhamento da plataforma APE nesta branch** e a única fonte de verdade para arquitetura, regras aprovadas, decisões, auditorias, implementação, pendências e validação.

A documentação produzida anteriormente em branches de desenvolvimento do Pix Prêmio e da Super Sena foi material temporário de trabalho. Ela não constitui documentação oficial paralela da APE e não deve ser tratada como fonte normativa independente. O conteúdo válido dessas etapas deve ser consolidado aqui, sem criar novos documentos de acompanhamento nem manter regras concorrentes.

Regras para a documentação:
- Registrar neste arquivo todas as decisões comuns e específicas dos dois produtos, mantendo explícitas as diferenças legítimas entre eles.
- Atualizar este arquivo quando uma regra, implementação, auditoria ou resultado de CI mudar.
- Não dividir a fonte de verdade entre `ARCHITECTURE.md`, `docs/INTEGRACAO_PRODUTOS_APE.md`, `docs/PIX_PREMIO.md`, `docs/SUPER_SENA.md` ou outros documentos derivados.
- Não considerar documentos temporários ou históricos como autoridade quando divergirem deste registro.
- Preservar intactos os documentos de origem em `docs/originais/`, conforme a decisão já estabelecida.

Não criar outro documento oficial de acompanhamento da APE.
## 8. Ordem de trabalho para a refatoração

1. Mapear o grafo de dependências dos modelos Prisma, serviços, rotas, componentes e testes atuais; identificar o que é comum, específico de sorteio e legado.
2. Definir a compra canônica que suporta ambos os produtos e modalidades PIX/CASH; migrar as duas emissões para esse fluxo, sem importação de dados antigos.
3. Consolidar comissão de 20%, fechamento às 18h, cobrança integral do repasse, quitação, bloqueio e carteira por cambista.
4. Unificar o resgate de prêmio e a transferência de saída, removendo a confirmação manual de prêmio e o crédito direto incompatível com resgate Pix.
5. Atualizar APIs, interface administrativa, interface da maquininha e menu do cambista para usar os serviços comuns.
6. Remover módulos, modelos, campos, enums, rotas, componentes, migrations e testes exclusivos de funcionalidades antigas, após verificar dependências.
7. Atualizar os documentos ativos e acrescentar testes unitários, de rota e PostgreSQL para os dois produtos operando juntos.
8. Executar a validação completa e auditar novamente o repositório para confirmar que não restaram referências ou código morto.

## 9. Testes obrigatórios

- Compra Pix e CASH dos dois produtos com idempotência e vínculo canônico.
- Comissão de 20% calculada e registrada uma única vez.
- Um fechamento diário consolidado por cambista, incluindo vendas dos dois produtos.
- Uma única cobrança integral de repasse por fechamento e rejeição de baixa parcial.
- Quitação Pix ou confirmação presencial com auditoria, desbloqueando os dois produtos.
- Concorrência entre venda, fechamento, pagamento e webhook sem duplicidade.
- Carteira única com comissões dos dois produtos, saldo bloqueado/liberado corretamente e um saque consolidado.
- Resgate de prêmio Pix Prêmio e Super Sena pelo mesmo fluxo, com suas respectivas regras de cálculo/eligibilidade.
- Transferência só marcada como paga após confirmação canônica do provedor.
- Remoção de caminhos de prêmio em espécie, mercadoria, pagamento manual e funcionalidades de loja que não pertençam à arquitetura atual.

## 10. Progresso da refatoração nesta etapa

Foram feitas alterações incrementais para retirar dependências diretas do Super Sena em partes do fluxo financeiro compartilhado:

- A criação de compra numérica agora consulta qualquer cobrança pendente do cambista, sem filtrar por produto, e usa o erro `CASHIER_FINANCIAL_BLOCKED`. O bloqueio é associado ao login do cambista.
- A quitação de uma cobrança libera os créditos de comissão ligados ao `settlementId`, sem filtrar por `productCode`; os eventos de auditoria passaram a usar nomes genéricos.
- A API do cambista lista cobranças sem filtro de produto e informa `financiallyBlocked` como estado financeiro consolidado.
- A API administrativa lista e confirma cobranças sem exigir `SUPER_SENA` no registro.
- Os fluxos atuais de emissão CASH do Pix Prêmio e criação de compra Pix do Pix Prêmio agora consultam cobrança pendente do cambista e recusam nova emissão/compra com `CASHIER_FINANCIAL_BLOCKED`, preservando a repetição idempotente de uma compra já criada.
- O estado de bloqueio exibido na tela inicial da maquininha é agora o estado financeiro consolidado, e a mensagem visual não atribui o bloqueio a um produto específico.
- A rotina de criação/reconciliação de cobranças de repasse e sua referência externa no Mercado Pago deixaram de usar o prefixo Super Sena e passaram a identificar a cobrança como operação financeira da carteira do cambista (`ape_cashier_remittance_*`). O processador foi renomeado para `processCashierRemittanceCharges`.
- O fechamento diário foi finalmente retirado do filtro `productCode = SUPER_SENA`: a busca do último fechamento, a chave idempotente, os créditos de comissão e a cobrança de repasse agora usam identidade consolidada APE. A rotina foi renomeada para `processDueCashierClosures`, e a rota interna e seus testes passaram a invocar os dois processadores genéricos.
- A emissão CASH do Pix Prêmio foi migrada para `createCashPixPremioPurchase`: agora cria uma `Purchase` canônica confirmada com `productCode=PIX_PREMIO`, emite o título na mesma transação, registra `CashierCommission` de 20% vinculada à compra e grava auditoria. A chave de idempotência é compartilhada entre compra e título, com validação de replay e teste dedicado. O endpoint foi conectado ao novo serviço.
- O histórico de fechamentos do cambista passou a consultar todos os fechamentos do login, sem filtro por produto.
- A interface do cambista e a área administrativa passaram a apresentar cobranças e bloqueio como estrutura financeira comum. A tela de histórico deixou de exibir os campos antigos de pagamento de prêmio em dinheiro e contagem de jogos.
- Testes de serviço e rotas foram atualizados para cobrir o bloqueio, a liberação e as consultas sem dependência de produto.

**Commits desta etapa:** `aaffd9c`, `653ef11`, `907a881`, `00f0388`, `5a1beba`, `57a61c0`, `699d878`, `824c916`, `0dd2b9e`, `8493586`, `d6ebc96`, `2e9586b`, `20f1ac1`, `2818628`, `04b657a`, `f5ee1e1`, `7179c85`, `f6c6594`, `f0299cd`, `68807fe`, `c12df66`, `60c331d`, `abf7ce9`, `096fdfa`, `bd467f2`, `dc5823c`, `8ab4e09`, `a2a40b4`, `6e2f3b6`, `7ed113f`, `8735423`, `062f58b`, `402a1db`.

Essas alterações são parciais. O fechamento automático agora usa identidade APE e agrega compras confirmadas dos dois produtos pelo serviço de cálculo compartilhado; ainda é necessário validar a consolidação em testes PostgreSQL e auditar os campos legados de jogos/prêmios no modelo de fechamento. A emissão CASH do Pix Prêmio agora usa a compra canônica; a interface de venda do Pix Prêmio ainda não está conectada. A integração do resgate do Super Sena ainda não foi convergida com a transferência Pix do Pix Prêmio. Não declarar a arquitetura unificada concluída.

## 10. Validação e limites de entrega

- A execução de CI #309 para o commit `e54bf81` falhou na etapa TypeScript: `create-numeric-purchase.ts` passou a lançar `CASHIER_FINANCIAL_BLOCKED`, mas o tipo `PurchaseServiceError` ainda não aceitava esse código. A falha foi corrigida no commit `5e5dbb2`, e a rota passou a responder HTTP 409 para esse bloqueio no commit `c097cf1`. A CI do novo HEAD ainda precisa ser consultada.
- Nenhum teste da suíte foi considerado aprovado com base nessa execução: os testes foram ignorados após a falha do TypeScript.
- A validação final deve abranger Prisma, TypeScript, testes, lint, PostgreSQL descartável e build web.
- Não gerar nem empacotar APK até a implementação e auditoria estarem concluídas e haver autorização expressa.
- Não fazer merge em `main`, release ou deploy sem autorização expressa.
- Não ativar transferências ou cobranças reais nem alterar credenciais sem autorização operacional expressa.
- Não considerar a refatoração concluída apenas porque a documentação foi atualizada: o código precisa corresponder às regras e passar pela validação completa.


### 10.1 Auditoria complementar do resgate numérico

A inspeção de `prisma/schema.prisma`, dos serviços de apuração e dos endpoints Asaas confirmou que a convergência do resgate ainda não pode ser feita com segurança por uma simples alteração no webhook. O modelo `PrizePaymentRequest` contém dados legados e alguns campos de transferência, mas falta o endpoint ativo que permita ao ganhador informar/confirmar sua chave Pix e criar uma solicitação de transferência. A autorização Asaas, o webhook e a reconciliação consultam somente `CouponPayoutTransferAttempt`.

O próximo passo técnico deve criar um serviço de resgate numérico com reserva transacional e idempotência, reutilizar o adaptador Asaas existente, registrar ID e estado canônico da transferência, e ampliar autorização/webhook/reconciliação para o registro numérico. Só depois de validar esse caminho com testes de serviço, rota e PostgreSQL será seguro remover `PRIZE_CREDIT` direto da apuração e excluir a confirmação manual. Não apagar os modelos legados antes de mapear suas referências e registros.


### 10.2 Implementação inicial do resgate numérico por Asaas

- A rota pública `src/app/api/public/receipt-verification/[receiptCode]/request/route.ts` passou a cifrar a chave Pix e iniciar uma transferência Asaas para o lote consolidado de prêmios do recibo. O lote mantém referência externa exata antes da chamada ao provedor; resultados ambíguos permanecem reservados para conciliação, e rejeições definitivas são registradas como `FAILED`.
- O webhook Asaas agora também correlaciona lotes numéricos pelo ID de transferência persistido e pela referência externa, valida valor e chave Pix no estado canônico do provedor, e cria `NumericPrizePayout` por linha somente quando o Asaas confirma `DONE`.
- A autorização de transferências Asaas reconhece lotes numéricos em estado `PROCESSING`, verificando valor e destino.
- A reconciliação independente consulta lotes numéricos em processamento, recupera transferências pela referência externa exata e reprocessa o estado canônico pelo webhook interno.
- A apuração numérica deixou de creditar `PRIZE_CREDIT` na carteira. Ela apenas calcula e persiste a obrigação do prêmio; o pagamento efetivo passa pelo resgate Pix. A carteira permanece para comissões e saques do cambista.
- Removidos o endpoint administrativo de confirmação manual de prêmio numérico e o serviço `registerNumericPrizePayout`, que permitiam marcar como pago um Pix feito fora do fluxo de transferência do provedor.
- A listagem administrativa de prêmios deixou de retornar chave Pix em texto puro; exibe somente a chave mascarada e o estado da transferência.

**Validação pendente:** as alterações precisam passar por TypeScript, testes de rotas/serviços, lint, migrações em banco PostgreSQL limpo e testes de integração. A cobertura ainda deve incluir: lote com vários prêmios, webhook duplicado, evento fora de ordem, rejeição definitiva, timeout após criação, recuperação por referência, divergência de chave/valor e concorrência entre resgate e expiração. Não declarar o resgate numérico concluído até essas validações.

### 10.3 — Retry seguro após falha definitiva de transferência numérica

- A solicitação pública de resgate só permite nova tentativa quando a solicitação anterior e seu lote estão ambos em estado terminal `FAILED`, e o status canônico registrado pelo Asaas é `FAILED` ou `CANCELLED` nos dois registros.
- A nova tentativa cria um novo lote e uma nova referência externa; o histórico do lote anterior permanece preservado. A linha de solicitação vinculada à participação é atualizada para o novo lote.
- Estados ambíguos, timeout, ausência de identificador do provedor, transferência ainda em processamento ou divergência entre lote e solicitação continuam bloqueados. A reconciliação não cria uma segunda transferência.
- A consulta pública expõe apenas os estados do provedor, sem revelar a chave Pix; a interface libera o formulário somente para falha terminal confirmada.
- A resposta da criação Asaas agora valida a presença do identificador antes de persistir a associação. Resposta sem ID é tratada como ambígua e permanece sujeita à reconciliação por referência externa.
- Validação CI do commit inicial de correção ainda deve ser concluída; o fluxo completo (testes, lint, migrações, integração e build web) permanece pendente de resultado verde. Nenhuma APK foi gerada; não houve merge, release ou deploy.
- Correção adicional de configuração: a reconciliação interna usa agora `ASAAS_PIX_EXIT_WEBHOOK_TOKEN`, a mesma variável documentada e validada pelo endpoint de webhook de saída. A variável anterior não constava no `.env.example` e faria a reconciliação falhar com configuração ausente.

### 10.4 — Parâmetros editáveis e multiplicadores fixos

- A tela de preços do Administrador Geral mantém editáveis somente o valor do título Pix Prêmio e o valor da jogada Super Sena.
- A tela global de grupo Pix Prêmio permite alterar o tamanho do próximo grupo e a quantidade de ganhadores (de 1 até o tamanho do grupo); o grupo em andamento preserva seu snapshot de tamanho e quantidade de ganhadores, e o próximo grupo recebe a configuração global mais recente.
- A tela de multiplicadores da Super Sena foi convertida para consulta, sem campos de edição. A API administrativa passou a responder 405 para PUT.
- A criação de novas compras Super Sena usa os multiplicadores oficiais fixos de `docs/SUPER_SENA.md`: Dezena 10×, Centena 100×, Milhar 1.000×, Quina 10.000× e Sena 100.000×. Os snapshots históricos permanecem inalterados.
- A configuração antiga em `Setting.numeric_prize_multipliers` não é mais lida na criação de novas compras; o valor aprovado fica no domínio do produto. O registro antigo não é removido automaticamente.
- A área `AdminStoreManager` foi saneada: deixou de expor edição por loja de comissão, modalidade, tamanho/ganhadores de lote e limite de cupons. O cadastro cria lojas na fila compartilhada, com comissão de referência fixa de 20%; a edição da loja permanece restrita à chave Pix operacional e ao status da loja.
- As colunas legadas de configuração por loja permanecem no schema para compatibilidade e não são mais alteráveis pela API administrativa de edição. O limite interno de cupons permanece com valor padrão fixo no cadastro, sem campo no painel.

### 10.5 — Quantidade configurável de ganhadores Pix Prêmio

- A configuração global do Pix Prêmio agora aceita tamanho do grupo e quantidade de ganhadores, validando de 1 até o tamanho do grupo.
- O grupo em andamento mantém seu snapshot original de tamanho e quantidade de ganhadores. A configuração alterada será aplicada ao próximo grupo criado.
- O fundo de premiação continua sendo 50% da arrecadação do grupo, sem redução ou aumento do percentual por causa da quantidade de ganhadores. O fundo é dividido igualmente entre os ganhadores sorteados.
- O sorteio escolhe ganhadores distintos, sem reposição. Cada título vencedor recebe um valor individual persistido em centavos; eventual sobra indivisível de centavos é atribuída um centavo por vez aos primeiros vencedores na ordem aleatória sorteada.
- A API de resgate, a consulta pública e a consulta da maquininha utilizam o valor individual persistido do título vencedor, não um valor uniforme presumido para todos.
- Foi adicionada a coluna opcional `Coupon.prizeAmountCents` e migração de backfill para preservar o valor de prêmios de ganhadores históricos.


### 10.5 — Auditoria dos caminhos paralelos de confirmação e reconciliação (31/12/2026)

**Princípio obrigatório:** webhook e consulta periódica são dois mecanismos de detecção/reconciliação, mas devem produzir um único resultado por operação. Ambos validam o estado canônico do provedor e convergem para o mesmo caso de uso interno. Nenhum mecanismo pode emitir título, liberar comissão, creditar carteira ou marcar transferência como paga por conta própria sem passar pelas validações e transições idempotentes correspondentes.

**Estado verificado no código da branch:**

- **Mercado Pago — compra de títulos:** `src/app/api/payments/mercadopago/webhook/route.ts` e `src/modules/payments/reconcile-pix-payment.ts` convergem para `confirmPixPayment` quando o pagamento está aprovado. Estados terminais negativos convergem para `cancelPendingPixPurchase`. A confirmação confere referência externa, moeda, valor e modalidade Pix; o serviço central usa transação serializável, bloqueio das linhas de compra/pagamento e retry limitado para conflitos de serialização.
- **Asaas — transferências de saída:** `src/app/api/internal/asaas/transfers/reconcile/route.ts` recupera transferências existentes por referência externa quando necessário e chama o mesmo handler canônico `src/app/api/payments/asaas/transfers/webhook/route.ts` usado pelas notificações. A reconciliação não cria nem reenvia transferências. O handler consulta novamente o estado canônico e valida referência, valor e destino antes de registrar conclusão.
- **Asaas — cobranças de repasse:** a reconciliação periódica em `src/app/api/internal/asaas/billing/reconcile/route.ts` agora encaminha pagamentos candidatos ao mesmo handler canônico `src/app/api/payments/asaas/webhook/route.ts` usado pelas notificações. O ID sintético é determinístico por pagamento, e o handler consulta novamente o estado canônico e executa a atualização condicional e a liberação idempotente do contador. Foi adicionado teste de rota cobrindo convergência, múltiplas correspondências, pagamento pendente, autenticação e configuração ausente. A validação CI desta alteração ainda está pendente.
- A rotina `scripts/internal-scheduler-worker.mjs` desativa as reconciliações Asaas quando o segredo não está configurado. O job de expiração do Super Sena também é opcional no worker. A ativação operacional depende da configuração correta dos segredos; não alterar segredos nem ambiente de produção nesta etapa.
- O texto antigo da seção 10.1, que dizia faltar endpoint ativo para o resgate numérico, está **superado** pelas implementações descritas nas seções 10.2 e 10.3. A seção 10.1 deve ser lida como registro histórico da auditoria anterior, não como estado atual.

**Validação CI:** a execução #420, no commit `fc0f82941662a1b5c2a02bea9e532b564b1bb13c`, falhou em `src/modules/rounds/round-lifecycle.postgres.integration.test.ts`: o teste de liquidação simultânea esperava `prizeCents = 4.000.000`, mas o registro persistido apresentou `2.000.000`. Os logs também registram conflitos de serialização em testes concorrentes, mas a falha assertiva reportada pelo Vitest foi a divergência do valor do prêmio. Não atribuir a falha a webhook/polling sem reproduzi-la e investigar a regra/snapshot do prêmio.

**Próximas correções técnicas, antes de declarar a arquitetura financeira concluída:**

1. Criar teste PostgreSQL de concorrência entre webhook e polling para a mesma cobrança Asaas e confirmar uma única quitação/liberação.
2. Investigar a divergência do teste de liquidação numérica (#420) na origem do cálculo/snapshot e corrigir o teste ou a implementação conforme a regra aprovada — nunca ajustar apenas o valor esperado sem evidência.
3. Validar retries e estados ambíguos de transferência, inclusive evento duplicado/fora de ordem e consulta concorrente, sem criar uma segunda transferência.
4. Manter CI verde antes de avançar para merge. Nenhum merge, APK ou deploy autorizado nesta etapa.

### 10.6 — CI #426 e correção da expectativa de apuração numérica

- A CI #426, no commit `de2bf7ece75b988609741d8b07236f8da07541ab`, passou por Prisma, geração do cliente, TypeScript, testes unitários/rotas, lint e migrações PostgreSQL; falhou em um teste de integração PostgreSQL.
- A falha foi localizada em `src/modules/rounds/round-lifecycle.postgres.integration.test.ts`: o teste esperava `4.000.000` centavos para uma aposta de 20 centavos com correspondência exata de seis dígitos.
- A implementação `calculateNumberPrizeCents` paga somente a categoria correspondente mais alta. Para correspondência exata, a categoria vencedora é sena; o snapshot padrão aplica multiplicador 100.000. Portanto, o valor determinístico é `20 × 100.000 = 2.000.000` centavos, não a soma de várias categorias.
- O teste foi corrigido para refletir essa regra já implementada, sem alterar cálculo, multiplicadores ou regra de premiação, no commit `2b26d750925cf8a6ffebc34c49ed7a566ea2a3dd`.
- **Validação pendente:** a nova CI desse commit precisa terminar. A execução #426 não deve ser considerada aprovada. Os logs também registraram conflitos de serialização PostgreSQL (`40001`) durante cenários concorrentes; embora o teste de liquidação tenha chegado à asserção e a única falha reportada tenha sido a expectativa de valor, esses conflitos devem continuar sob observação nas próximas execuções.

### 10.7 — Obrigatoriedade do agendador Super Sena

- A auditoria confirmou que a expiração automática dos prêmios numéricos não era garantida pela inicialização do worker: `SUPER_SENA_ROUND_SCHEDULER_SECRET` estava documentado como opcional e o worker desativava silenciosamente esse job quando o segredo não estava configurado.
- Esse mesmo job é responsável pelo ciclo de vida das rodadas (criação, abertura, fechamento, sorteio, apuração e expiração de prêmios não solicitados após sete dias da publicação efetiva do resultado). A ausência do job comprometeria mais do que a manutenção de prêmios.
- O worker agora trata a ausência/invalidade desse segredo como dependência obrigatória de inicialização, assim como `ROUND_SCHEDULER_SECRET`, no commit `ac6f56706d86c53f2e1ac4124729a4f3529bb69e`.
- O arquivo `.env.example` agora identifica `SUPER_SENA_ROUND_SCHEDULER_SECRET` como obrigatório e explica sua responsabilidade, no commit `7af10c999b7ca7dd6bd59ed66a6248bbadb0969c`.
- **Operação:** o ambiente de execução precisa receber um segredo aleatório independente de pelo menos 32 caracteres, igual no worker e na configuração do endpoint. Não foi alterado nem acessado nenhum segredo real.
- **Validação pendente:** a CI deve validar a sintaxe e os testes; a configuração efetiva do ambiente de hospedagem ainda precisa ser confirmada antes de considerar a rotina ativa em produção. Nenhum deploy foi realizado.

### 10.8 — Ajuste do teste de liquidação numérica

- A CI #431, no commit `856b69f4d007d51e33cfcfd750e55122c6f35a8f`, confirmou que a expectativa de valor já estava corrigida, mas falhou na asserção `prizeCreditedAt != null` do teste de liquidação simultânea.
- A implementação atual de `settleNumericRoundPrizes` persiste `prizeCents` e registra a obrigação do prêmio; ela não credita carteira nem marca o prêmio como pago/creditado. O resgate e a transferência Pix são um fluxo posterior, compartilhado.
- O teste foi renomeado para descrever o comportamento real e agora espera `prizeCreditedAt = null`, preservando a verificação de que a apuração foi registrada uma única vez. Alteração no commit `6c71f56579d9d0ce6edb76d3a6318273ed2fbe30`.
- **Validação pendente:** a CI desse commit precisa concluir. Os logs ainda mostram conflitos de serialização PostgreSQL em outros testes concorrentes; não há evidência de que tenham causado a asserção final, mas devem ser acompanhados.

### 10.9 — Correção da base de aposta da Super Sena (31/12/2026)

- A regra comercial oficial estabelece valor inicial mínimo de **R$ 5,00 por jogada**.
- A aposta é dividida em cinco parcelas iguais de **R$ 1,00 (100 centavos)**: Dezena, Centena, Milhar, Quina e Sena. Não existe parcela de R$ 0,20 por modalidade na aposta mínima.
- A função `allocateNumberStake` já aplica essa divisão para uma aposta de R$ 5,00. O erro estava no fixture do teste PostgreSQL, que criava uma compra de R$ 1,00 e cinco parcelas de R$ 0,20, contrariando a regra comercial.
- O fixture foi corrigido para total de 500 centavos e 100 centavos em cada categoria. Em uma correspondência exata de seis algarismos, somente Sena é paga: 100 centavos × 100.000 = **10.000.000 centavos (R$ 100.000,00)**.
- Essa correção altera somente os dados do teste; não altera o preço mínimo, a divisão, os multiplicadores ou a regra de pagar apenas a categoria de maior precisão.
- Os valores de R$ 0,20 e R$ 2.000.000 registrados nas seções históricas 10.6 e 10.8 descrevem o fixture incorreto anterior e **não são regra comercial nem valor de referência da aposta mínima**.

### 10.10 — Validação do mínimo comercial de R$ 5,00

- A validação de preço dos produtos agora rejeita valores inferiores a **500 centavos (R$ 5,00)**, tanto no parser de domínio quanto na API e na tela administrativa de preços.
- A função de divisão da aposta Super Sena também rejeita totais inferiores a 500 centavos. Na aposta mínima, cada uma das cinco modalidades recebe exatamente 100 centavos.
- Os testes de divisão e cálculo foram atualizados para não usar apostas abaixo do mínimo comercial. Os cenários de sobra de centavos continuam cobertos com apostas a partir de R$ 5,00.
- O preço continua configurável pelo Administrador Geral para novas compras, respeitando o piso de R$ 5,00. Compras e snapshots históricos não são recalculados.
- Commits desta correção: `d006b16`, `16e0e30`, `36f2226`, `1783e20`, `4b9b11b`, `b920914`, `f3d45a7`.

### 10.11 — Mínimo de R$ 5,00 para os dois produtos

- Confirmação expressa da regra comercial: o mínimo é **R$ 5,00 tanto para o título Pix Prêmio (Meu Vale Pix) quanto para a jogada Super Sena**.
- O domínio, os defaults, a API e a interface administrativa agora validam o piso de 500 centavos para ambos os produtos.
- A decisão anterior em `docs/DECISAO_PRECOS_E_GRUPO_CONFIGURAVEIS.md` que ainda descrevia o intervalo a partir de R$ 1,00 foi corrigida para R$ 5,00.
- Nenhuma compra histórica, cobrança ou snapshot foi reprecificado.
- Commit da correção documental: `eb8f155`.


### 10.12 — Auditoria dos pontos de entrada e da administração de resgates (31/12/2026)

A revisão da árvore de rotas e dos componentes administrativos identificou desconexões que precisam ser resolvidas antes de declarar o resgate unificado:

- `src/components/admin/admin-payment-requests.tsx` não é importado pela página ativa `src/app/admin/page.tsx`. O componente ainda tenta carregar `/api/admin/payment-requests` e confirmar prêmios por `/api/admin/prizes/[lineId]/payout`, mas nenhuma dessas rotas existe na árvore da branch. Portanto, esse componente é código órfão/desatualizado e não constitui um fluxo administrativo funcional.
- A página ativa usa `AdminPrizePayout`, que consulta `/api/admin/prizes/pending`. Essa rota lista linhas numéricas de vendas de cambista com `PrizePaymentRequest` em estado PENDING/PROCESSING e sem baixa registrada. A interface ativa é somente de consulta: informa que a confirmação é automática pelo webhook Asaas.
- A árvore atual de `src/app/api` contém rotas de webhook, autorização e reconciliação de transferências Asaas, além de rotas de solicitação de resgate dos cupons Pix Prêmio. Não foi localizada uma rota pública/autenticada específica para o ganhador numérico informar a chave Pix e criar `PrizePaymentRequest` / `PrizePaymentBatch`. A existência dos modelos Prisma e do processamento de webhook não comprova que o ganhador consiga iniciar esse fluxo. A criação e o vínculo inicial do lote precisam ser rastreados e testados antes de qualquer implementação.
- O webhook e a reconciliação de transferências tratam os dois modelos (`CouponPayoutTransferAttempt` e `PrizePaymentBatch`) em ramificações separadas. A autorização Asaas também consulta os dois modelos separadamente. Isso reaproveita o provedor e o endpoint, mas ainda não representa um único serviço/registro de ciclo de vida financeiro.
- A rota de reconciliação numérica consulta lotes em PROCESSING, localiza transferência pela referência externa e encaminha a transferência ao webhook canônico. A revisão ainda precisa verificar concorrência, ambiguidade de referência, falhas de criação/timeout e reprocessamento dos lotes numéricos com testes PostgreSQL equivalentes aos existentes para CouponPayout.

**Próximas ações obrigatórias antes de editar o domínio:** rastrear todos os locais que criam `PrizePaymentRequest` e `PrizePaymentBatch`; confirmar o caminho real de solicitação do ganhador; documentar estados e reservas de valor; comparar retry/reconciliação dos dois fluxos; então desenhar um contrato único de payout e migrar consumidores gradualmente. Não criar baixa manual nem transferir dinheiro fora do Asaas. Não remover modelos/migrations antes de comprovar que não há dados ou dependências em execução.

**Limite desta revisão:** a ausência das duas rotas chamadas pelo componente órfão foi confirmada pela árvore da branch. A ausência de um ponto de entrada numérico foi observada na árvore de rotas, mas deve ser cruzada com server actions e chamadas indiretas antes de ser tratada como ausência definitiva.


### 10.13 — Correção do rastreamento do resgate numérico e lacunas de cobertura (31/12/2026)

A continuação da inspeção corrigiu uma conclusão preliminar da seção 10.12: **o ponto de entrada do ganhador da Super Sena existe**. Ele não está em uma rota genérica de `/api/admin`, mas no QR Code do recibo físico:

- `src/app/verificar-recibo/[receiptCode]/page.tsx` renderiza `ReceiptVerification`.
- `src/components/receipts/receipt-verification.tsx` consulta o recibo e oferece formulário para o ganhador informar tipo e chave Pix.
- O formulário chama `POST /api/public/receipt-verification/[receiptCode]/request`.
- A rota valida recibo e pagamento, verifica a linha premiada e o prazo, recalcula as premiações elegíveis do recibo, reserva `PrizePaymentBatch` e `PrizePaymentRequest` em transação serializável e inicia uma transferência Pix pelo Asaas. Falhas ambíguas permanecem PROCESSING para reconciliação; rejeições definitivas são registradas como FAILED.
- O webhook e a reconciliação atualizam o lote e suas solicitações. A página pública consulta novamente o recibo e exibe os estados.

A seção 10.12 continua correta quanto ao componente `admin-payment-requests.tsx` ser órfão e suas rotas não existirem, mas a afirmação de que não havia ponto de entrada numérico deve ser considerada **superada por esta seção**.

**Lacunas e riscos identificados para correção/testes:**

1. A rota de solicitação não possui arquivo `route.test.ts` na árvore atual. O teste existente `src/app/api/public/receipt-verification/[receiptCode]/route.test.ts` cobre a consulta GET do recibo, não a criação do lote, reserva concorrente, chamada Asaas, rejeição ou timeout do POST.
2. O POST filtra `candidates` por rodada publicada nos últimos sete dias. Entretanto, a validação anterior de `selected` permite explicitamente uma solicitação já iniciada dentro do prazo (`alreadyRequestedInTime`). Se a transferência ficar ambígua/processando e a janela de sete dias passar, a consulta GET continua tratando a solicitação tempestiva como não expirada, mas um novo POST/reprocessamento não encontra a linha antiga em `candidates` e retorna `PRIZE_NOT_AVAILABLE`. Isso cria divergência entre a elegibilidade exibida e o caminho de recuperação. Corrigir preservando a regra: solicitação tempestiva pode ser acompanhada/reprocessada apenas após resultado terminal seguro do Asaas; nunca liberar ou duplicar transferência ambígua.
3. A rota usa `receiptCode` como prova pública de posse, sem autenticação de conta e sem rate limit equivalente ao endpoint de resgate de cupom. A segurança desse modelo precisa ser explicitamente testada (tentativas, abuso e proteção do código de recibo), sem assumir que o código seja segredo suficiente.
4. O formulário público exibe um único formulário associado ao primeiro prêmio elegível, enquanto o POST seleciona e agrupa todos os prêmios elegíveis do recibo em um único lote. Essa é uma decisão de UX/contrato a validar, especialmente quando existem várias linhas premiadas em rodadas diferentes.
5. O processamento numérico e o de CouponPayout continuam com modelos, reserva, tentativas, reconciliação e regras de retry distintas. A reutilização de Asaas/webhook não constitui ainda um ciclo de vida unificado. O modelo comum deve preservar snapshots, taxas, histórico, prazo e referência por item, sem reescrever valores históricos.

**Próxima sequência técnica:** criar testes de rota para o POST numérico; reproduzir a divergência do prazo de sete dias com uma solicitação tempestiva ainda PROCESSING/UNKNOWN; definir e testar a política de retomada; testar concorrência de dois POSTs para o mesmo recibo, timeout após criação no Asaas, webhook antes de anexar o ID, webhook duplicado/fora de ordem e múltiplos prêmios no mesmo recibo. Só depois avaliar extração de um serviço comum de transferências/payouts. Nenhuma regra comercial ou financeira deve ser alterada nessa etapa.


### 10.14 — Regra de taxas extraordinárias no resgate de prêmios (documentada e corrigida em 31/12/2026)

A regra comercial comum está registrada neste documento oficial, na seção 10.14. Nenhum documento temporário de produto ou integração constitui fonte normativa paralela. As taxas são avaliadas **por prêmio individual/ganhador**, nunca sobre a soma do recibo: quando um prêmio bruto individual for de R$ 1.000,00 ou mais, incidem 5% de taxa administrativa e 5% de taxa de transação bancária sobre aquele prêmio. O limite é inclusivo e não existe teto máximo: R$ 1.000,00, R$ 1.001,00, R$ 1.002,00, R$ 2.000,00, R$ 10.000,00 e qualquer valor superior também sofrem as duas taxas. Somente prêmio individual abaixo de R$ 1.000,00 fica isento. Vários ganhadores são avaliados separadamente; por exemplo, dez ganhadores com prêmio individual de R$ 1.000,00 pagam as duas taxas cada um.

No Super Sena, o acerto de categorias inferiores que acompanha um acerto de categoria superior não constitui prêmios adicionais: paga-se exclusivamente a categoria de maior precisão, e as taxas são calculadas uma única vez sobre esse único prêmio. No Pix Prêmio, a mesma regra fica preparada para quando o valor individual do prêmio alcançar o limite; o valor atualmente configurado de R$ 500,00 não atinge o limite e, portanto, não gera descontos.

**Correção técnica:** o commit `30d3338` alterou `calculatePrizeFeeBatch` para aplicar `calculatePrizeFees` individualmente a cada linha/ganhador, e depois somar os valores calculados. O commit `5225b67` acrescentou testes de incidência individual, incluindo múltiplos ganhadores, prêmios abaixo do limite cuja soma ultrapassa R$ 1.000,00 e lotes mistos. A rota GET pública retorna a prévia de taxas calculada no servidor e o componente `ReceiptVerification` exibe bruto, taxa administrativa, taxa bancária, total de descontos e líquido antes da solicitação Pix. Alterações nos commits `1a67dab` e `ff3ddcd`; CI #476 concluiu com sucesso no commit `ff3ddcd`. Essa evidência valida o código até esse commit, não alterações documentais posteriores. Não recalcular nem alterar registros históricos.
 
### 10.15 — Recuperação de solicitação numérica iniciada dentro do prazo (31/12/2026)

- Corrigida a divergência identificada na seção 10.13: o POST de resgate não descarta mais, pelo filtro inicial de candidatos, uma linha cuja solicitação foi registrada dentro dos sete dias após a publicação do resultado, mesmo que a janela pública já tenha terminado.
- A elegibilidade temporal foi centralizada em `src/domain/numeric-prize-claim-window.ts`. Uma nova solicitação continua proibida após o prazo; uma solicitação tempestiva permanece elegível apenas para recuperação.
- A correção **não libera repetição de transferência ambígua**: permanecem obrigatórias as verificações posteriores de estado terminal do provedor, com concordância entre a solicitação e o lote em FAILED/CANCELLED. Lotes PROCESSING, timeout, ausência de ID ou estado ambíguo continuam bloqueados para retry.
- Adicionado teste unitário para solicitação dentro do prazo, solicitação nova após o prazo, pedido tempestivo recuperado depois do prazo, pedido originalmente tardio e ausência de publicação.
- A consulta de candidatos agora considera todas as rodadas concluídas daquele recibo e aplica a janela temporal no domínio, preservando somente linhas ainda no prazo ou com pedido tempestivo.
- Nenhuma taxa, percentual, valor de prêmio, snapshot ou regra comercial foi alterado. Nenhuma transferência real foi iniciada.
- A CI #476, no commit `ff3ddcdc7dc29016d7ca85773bc0474ac68077ed`, concluiu com sucesso e validou a correção de recuperação temporal. A atualização documental posterior não teve execução de CI própria até este registro.


 
### 10.16 — Cruzamento do documento oficial com a estrutura da branch (31/12/2026)

Auditoria realizada sobre a árvore recursiva do commit `acdc87c31fa6bb62ac9c02ad60d185c6a89ef539`, a documentação de acompanhamento, o schema Prisma, rotas, componentes e serviços relacionados aos dois produtos.

**Divergências documentais corrigidas:**
- `README.md` descrevia a antiga plataforma de benefícios, perfis STORE_ADMIN, prêmios abandonados após 30 dias e fluxos de saque para loja. Foi reescrito para apresentar APE, Pix Prêmio e Super Sena, as regras financeiras atuais e o documento oficial único.
- `ARCHITECTURE.md` afirmava que Pix Prêmio sempre teria exatamente um ganhador. O código de `src/app/api/admin/coupon-draw-config/route.ts`, `src/components/admin/admin-shared-coupon-draw-config.tsx` e `src/modules/benefits/issue-coupon.ts` confirma quantidade configurável de 1 até o tamanho do grupo, persistida em `CouponBatch.winnersPerBatch`. A arquitetura técnica foi corrigida para refletir o snapshot.
- `ARCHITECTURE.md` informava faixa de preço iniciada em R$ 1,00. O piso comercial atual é R$ 5,00; o texto técnico foi corrigido.
- `ARCHITECTURE.md` foi reclassificado como referência técnica complementar, sem autoridade normativa independente. Sua seção de referência aponta somente para este documento oficial.
- `src/app/admin/page.tsx` ainda identificava a gestão como Meu Vale Pix, descrevia os resgates como se a administração registrasse pagamentos manualmente e limitava os repasses ao Super Sena. Os textos foram alinhados à marca APE, ao acompanhamento automático de resgates e aos repasses consolidados.

**Divergências do próprio registro de auditoria corrigidas:**
- A seção 5.4 dizia que o webhook Asaas não tratava os lotes numéricos. A leitura de `src/app/api/payments/asaas/transfers/webhook/route.ts` confirmou que trata CouponPayout e PrizePaymentBatch em ramificações separadas.
- A seção 5.4 dizia que `settleNumericRoundPrizes` creditava prêmio em LedgerEntry. A implementação atual apenas calcula e persiste a obrigação em `NumericParticipationLine.prizeCents`; não credita carteira nem marca o prêmio como pago.
- A seção 5.4 citava uma rota administrativa de pagamento numérico que não existe na árvore. O componente `AdminPrizePayout` ativo é somente de consulta.
- A seção 10.14 foi atualizada para apontar a regra de taxas neste documento, e não para uma especificação temporária externa.
- A seção 10.15 foi atualizada: CI #476 passou no commit `ff3ddcdc7dc29016d7ca85773bc0474ac68077ed`. O commit documental posterior não foi validado por uma CI própria.

**Pendências reais confirmadas pela estrutura:**
1. **Unificação do resgate:** `CouponPayout`/`CouponPayoutTransferAttempt` e `PrizePaymentBatch`/`PrizePaymentRequest` ainda são ciclos de vida e persistência separados. O webhook e a reconciliação compartilham endpoint/caso de entrada, mas mantêm ramificações e modelos distintos. Extrair o serviço comum de resgate/transferência e padronizar estados, idempotência, retries, conciliação e auditoria sem apagar snapshots ou histórico.
2. **Reconciliação:** `src/app/api/internal/asaas/transfers/reconcile/route.ts` possui rotinas separadas para tentativas CouponPayout e PrizePaymentBatch. Criar cobertura PostgreSQL de concorrência, múltiplas correspondências, timeout, webhook duplicado/fora de ordem e transferência sem ID vinculada.
3. **Administração:** `src/components/admin/admin-payment-requests.tsx` permanece órfão e chama endpoints que não existem. Não está importado pela página administrativa ativa. Remover após confirmar dependências e testes; não reativar baixa manual de prêmio.
4. **Legado de benefícios/loja:** a página administrativa ainda importa `AdminStoreManager`, `AdminBenefitsOverview`, `AdminUnpaidPrizeDashboard` e outros componentes de loja/benefícios. Há rotas e modelos de StoreBilling, StoreBillingCoupon, StorePixKey e reivindicação de cupons. A política de banco novo e ausência de importação não basta para remover automaticamente; mapear referências e separar o que é necessário para cadastro operacional de cambistas do que é legado de loja/benefícios, então remover o excedente.
5. **Android:** existe `.github/workflows/build-unified-apk.yml`, mas é workflow manual (`workflow_dispatch`) e separado da CI de qualidade. Não foi executado nesta auditoria. Manter sem disparar até autorização expressa e conclusão da integração Android.
6. **Documentação temporária:** a árvore ainda contém documentos de especificação e auditoria de etapas anteriores em `docs/`, incluindo arquivos Pix Prêmio, Super Sena e integração. Eles não podem ser tratados como fontes oficiais. A consolidação/retirada desses materiais deve preservar `docs/originais/` e evitar apagar pesquisas técnicas que ainda sustentem decisões de implementação. Nenhum arquivo histórico foi apagado nesta auditoria.

**Ordem de continuidade para não perder o rumo:**
1. concluir inventário de dependências de Store/benefícios e identificar o mínimo de cadastro/relacionamento necessário aos cambistas;
2. unificar resgate e transferência dos dois produtos, começando por testes de contrato/integração e sem ativar transferências reais;
3. concluir testes de segurança, concorrência e reconciliação dos resgates;
4. alinhar a interface administrativa e do cambista ao fluxo comum;
5. concluir integração ponta a ponta do Android sem gerar APK;
6. atualizar este documento com cada evidência e só avançar de etapa após CI verde.

Nenhuma regra comercial foi alterada nesta auditoria. Nenhum dado foi migrado, nenhuma transferência real foi iniciada e nenhum APK foi gerado.

### 10.17 — Consolidação de decisões implementadas no código e ainda insuficientemente registradas (31/12/2026)

Esta seção registra decisões que já aparecem na implementação, mas estavam descritas de forma incompleta ou contraditória no documento oficial. O código foi usado como evidência de comportamento implementado; esta atualização documental não cria nem altera regra comercial.

**Pix Prêmio — quantidade configurável de ganhadores por grupo**

- A quantidade de ganhadores não é fixa em um. O padrão inicial é um, mas o Administrador Geral pode configurar `winnersPerBatch` entre 1 e `batchSize`, com tamanho do grupo entre 1 e 100.000 títulos.
- A configuração é global, compartilhada por todas as lojas, e as alterações passam a valer para o próximo grupo criado. O grupo em andamento preserva o tamanho e a quantidade de ganhadores registrados em seu snapshot.
- Os 50% da arrecadação destinados ao prêmio são divididos igualmente entre os ganhadores selecionados. A distribuição comercial permanece 50% ganhadores, 30% plataforma e 20% cambista; a configuração do número de ganhadores não altera esses percentuais.
- Evidências: `src/app/api/admin/coupon-draw-config/route.ts` valida os limites; `src/components/admin/admin-shared-coupon-draw-config.tsx` expõe os dois parâmetros e informa o efeito somente nos próximos grupos; `src/modules/benefits/issue-coupon.ts` aplica a configuração e o snapshot; `CouponBatch.winnersPerBatch` persiste a regra por grupo.
- A expressão “um ganhador” deve ser entendida somente como configuração inicial/padrão, não como limite permanente.

**Taxas de resgate — cálculo individual e apresentação prévia**

- A regra comercial e os percentuais já constam na seção 10.14; esta auditoria confirma sua implementação técnica na branch.
- `src/domain/prize-fees.ts` calcula 5% de taxa administrativa e 5% de taxa de transação bancária por prêmio individual, com incidência a partir de R$ 1.000,00 inclusive. `calculatePrizeFeeBatch` aplica o limite separadamente a cada linha/ganhador e só depois agrega os totais.
- `src/app/api/public/receipt-verification/[receiptCode]/route.ts` calcula a prévia no servidor; `src/components/receipts/receipt-verification.tsx` apresenta valor bruto, taxas discriminadas, total de descontos e líquido antes da solicitação Pix. O POST `src/app/api/public/receipt-verification/[receiptCode]/request/route.ts` persiste os valores calculados e envia ao Asaas o líquido, não o bruto.
- Os valores são calculados em centavos inteiros. Os testes em `src/domain/prize-fees.test.ts` cobrem o limite de R$ 999,99/R$ 1.000,00, ganhadores independentes, lotes mistos e a situação em que a soma de prêmios abaixo do limite ultrapassa R$ 1.000,00 sem gerar taxa.
- A taxa não altera a distribuição comercial 50/30/20 nem a comissão de 20% do cambista e não deve ser aplicada ao saque da carteira do cambista. A regra completa permanece na seção 10.14.

**Super Sena — apuração e pagamento são etapas distintas**

- `src/modules/rounds/settle-numeric-round-prizes.ts` calcula e persiste a obrigação de prêmio em `NumericParticipationLine.prizeCents`, com validação do snapshot e transação serializável. Não credita a carteira, não cria por si só a transferência e não marca o prêmio como pago.
- O resgate é iniciado posteriormente pelo QR Code do recibo, com informação da chave Pix, validação do pagamento original, elegibilidade e prazo de sete dias. O serviço de transferência e o webhook Asaas confirmam o resultado financeiro; a apuração do sorteio não equivale à quitação.
- Esta distinção deve ser preservada na interface, nos relatórios e nos testes: prêmio apurado, resgate solicitado, transferência em processamento e prêmio pago são estados diferentes.

**Limites e pendências que permanecem**

- A configuração de ganhadores e as taxas estão implementadas no domínio e nos caminhos consultados, mas a unificação do ciclo de vida de resgate entre `CouponPayout` e `PrizePaymentBatch` continua pendente, conforme seção 10.16.
- A rota POST de resgate numérico ainda precisa de cobertura específica de rota e testes PostgreSQL para concorrência, timeout, webhook duplicado/fora de ordem e recuperação segura; os testes unitários de cálculo das taxas não substituem essa cobertura.
- A CI #481, no commit `5961bea7564115bdda816a6a29c362a3ea3a0f65`, estava em andamento no momento desta atualização. Não declarar esta atualização validada por CI até que todos os jobs terminem com sucesso.
- Esta consolidação não altera percentuais, valores mínimos, multiplicadores, prazo de resgate, taxas, provedor ou qualquer outra regra comercial; não executa transferência real, não gera APK, não faz merge e não realiza deploy.

### 10.18 — Reforço do acerto do cambista: Pix como fluxo principal e baixa presencial em espécie (31/12/2026)

A decisão operacional é manter **uma única cobrança de repasse por fechamento**, com duas formas válidas de quitação:

1. **Fluxo principal — Pix na maquininha:** no fechamento diário das 18h (Brasília), o sistema apura o total bruto das vendas CASH do cambista e cria a cobrança integral. O processo de cobrança gera uma ordem Pix no Mercado Pago. A área do cambista deve apresentar QR Code, código copia e cola e o estado da cobrança para que ele pague diretamente pela maquininha. A quitação só é reconhecida após confirmação canônica do Mercado Pago, por webhook/reconciliação.
2. **Alternativa presencial — dinheiro em espécie:** quando o cambista tiver recebido as vendas em dinheiro e não quitar a cobrança via Pix, poderá entregar o valor pessoalmente. O Administrador Geral recebe o dinheiro e utiliza a tela de repasses pendentes para confirmar o recebimento integral e dar baixa na mesma cobrança. A ação exige o valor integral, confirmação explícita do administrador e permite registrar referência/observação.

**Implementação existente confirmada na branch:**

- `src/modules/automatic-cashier-settlement.ts` cria a `CashierRemittanceCharge` pelo valor integral das vendas CASH no fechamento e `processCashierRemittanceCharges` cria/reutiliza a ordem Pix do Mercado Pago, persistindo QR Code, copia e cola e link do ticket.
- `src/app/api/cashier/remittances/route.ts` disponibiliza ao cambista as cobranças, dados Pix e estado de bloqueio financeiro (`financiallyBlocked`).
- `src/app/api/admin/cashier-remittances/route.ts` lista cobranças pendentes para o Administrador Geral.
- `src/components/admin/admin-cashier-remittances.tsx` apresenta a ação **“Confirmar recebimento integral”**, exige que o administrador marque a confirmação de recebimento e permite observação/referência opcional.
- `src/app/api/admin/cashier-remittances/[chargeId]/confirm/route.ts` restringe a operação ao Administrador Geral, valida origem da requisição e exige que `receivedAmountCents` seja exatamente igual ao valor da cobrança. Baixa parcial é rejeitada.
- `src/modules/cashier-remittance.ts` centraliza a quitação: tanto a confirmação canônica do Mercado Pago quanto a confirmação manual presencial marcam a mesma cobrança como paga, liberam a comissão vinculada ao fechamento uma única vez e gravam evento de auditoria. A baixa manual registra `confirmedById`, `manuallyConfirmedAt` e referência opcional.
- `src/app/admin/page.tsx` importa e renderiza `AdminCashierRemittances`, portanto a funcionalidade está conectada à página ativa do Administrador Geral.

**Regra de operação e segurança:**

- A baixa manual significa que o Administrador Geral efetivamente recebeu o dinheiro em espécie fora da plataforma. Não é uma aprovação antecipada, promessa de pagamento ou simples confirmação do cambista.
- A baixa é sempre integral, idempotente e vinculada à cobrança original. Se a cobrança já estiver paga, não deve liberar comissão novamente.
- Pix e dinheiro presencial não podem quitar a mesma cobrança duas vezes. Ambos convergem para `settleCashierRemittance`, que bloqueia a linha, verifica o estado e atualiza a cobrança e a comissão em transação serializável.
- A comissão de 20% permanece calculada separadamente e bloqueada até a quitação do repasse correspondente. A quitação libera a comissão; não reduz o valor bruto que o cambista deve repassar.
- A baixa manual não substitui nem desativa o QR Code Pix, que continua sendo o meio principal de cobrança e pagamento na maquininha.

Esta seção reforça uma regra operacional já implementada; não solicita criação de uma segunda cobrança nem alteração de percentuais, prazos ou valores. A validação por CI e os testes de concorrência entre confirmação Pix e baixa manual devem continuar sendo acompanhados antes de declarar o fluxo concluído.

### 10.19 — Continuação do inventário Store/benefícios e correção de texto administrativo (31/12/2026)

**Correção de interface realizada:**

- Em `src/app/admin/page.tsx`, a descrição do painel de configuração do grupo Pix Prêmio deixou de afirmar que existe um ganhador fixo. O texto agora informa que o Administrador Geral define quantidade de títulos e ganhadores e que o grupo preserva o snapshot configurado na criação.
- A correção é somente textual; não altera `winnersPerBatch`, sorteio, distribuição 50/30/20 ou qualquer valor.
- Commit: `5dfefacdb4663bc411b3eba897a5635a1bd2c02e`.

**Dependências Store confirmadas no código:**

- `src/app/admin/page.tsx` importa e renderiza `AdminStoreManager` e `AdminBenefitsOverview`; portanto, esses componentes não são órfãos.
- `src/app/store/page.tsx` é uma página ativa protegida por `requireRole("STORE_ADMIN")`. Ela renderiza gestão de cobrança, terminais, chave Pix e histórico de cupons.
- `src/app/api/admin/stores/route.ts` cria em transação um usuário `STORE_ADMIN`, um registro `Store` e uma `StorePixKey`; a interface administrativa permite consultar lojas, alterar chave Pix e bloquear/ativar a loja.
- A emissão global do Pix Prêmio em `src/modules/benefits/issue-coupon.ts` usa `CouponQueueState.id = "global"` e cria `CouponBatch` com `storeId = null`, mas cada `Coupon` ainda exige `storeId` e `issuedById`. A loja permanece, portanto, como vínculo de origem/atribuição operacional dos títulos, mesmo quando a fila e o sorteio são globais.
- O painel da loja mostra o grupo global e a quantidade de ganhadores do snapshot. O cadastro da loja configura `couponDrawMode = SHARED`; não cria uma fila individual.
- A rota `src/app/api/store/coupon-claims/route.ts` responde HTTP 410 e informa que o resgate de prêmios pela loja foi descontinuado. Essa rota não deve ser confundida com a emissão global de títulos nem com o resgate Pix do ganhador.

**Legado financeiro/benefícios ainda ativo e que exige decisão antes de remoção:**

- `StoreBilling`, `StoreBillingCoupon`, `StorePixKey`, `createStoreBillingPixCharge`, `releasePaidStoreBillingCounter` e `src/app/api/store/billing/route.ts` sustentam uma cobrança Pix separada da loja via Asaas, calculada a partir de `Coupon.platformFeeCents`. O painel `StoreBillingManager` ainda a expõe.
- Esse fluxo não corresponde ao modelo financeiro comum atualmente aprovado para APE: distribuição Pix Prêmio 50/30/20, comissão de cambista de 20%, fechamento consolidado por login às 18h e repasse CASH via Mercado Pago. Não tratar a cobrança antiga da loja como substituta do repasse do cambista.
- `StorePixKey` é criada e editada pelo cadastro/administração de loja, mas a chave é salva como não verificada no serviço `saveStorePixKey`; a confirmação de titularidade informada pelo formulário administrativo precisa ser revista separadamente antes de se considerar essa chave validada.
- `AdminBenefitsOverview` agrega indicadores de cupons, prêmios e lojas; `AdminCouponMonitor` consulta cupons e contém ações de retry de `CouponPayout`. Esses elementos ainda são consumidos pela administração ativa e não podem ser apagados sem mapear suas substituições.
- `src/components/store/store-coupon-history.tsx`, `store-terminal-manager.tsx`, `store-pix-key-manager.tsx` e `store-billing-manager.tsx` são importados pela página ativa de loja. O inventário deve rastrear seus endpoints, modelos, permissões e testes antes de remover ou migrar o perfil `STORE_ADMIN`.

**Conclusão desta etapa:** não remover modelos ou rotas Store em bloco. Primeiro definir, com base nas regras APE já aprovadas, se o cadastro `Store` e o perfil `STORE_ADMIN` permanecem como identidade administrativa da unidade operacional, ou se devem ser substituídos pelo cadastro único de cambista. Em seguida, separar os vínculos mínimos necessários à emissão/auditoria global dos módulos financeiros antigos de loja, especialmente StoreBilling e a chave Pix da loja. Nenhuma alteração financeira foi feita nesta etapa.

**CI:** a execução #483, run `52956316843`, no commit `a77c6e13fd56d34fe7b05c66019ca8cbcffa99bd`, terminou com sucesso em todos os passos do job `quality`: validação Prisma, TypeScript, testes unitários/rotas, lint, migrações em PostgreSQL limpo, testes de integração PostgreSQL e build web. A execução #481 foi cancelada; a #483 é a validação verde do commit `a77c6e13`. O commit textual `5dfefac` desta seção ainda precisa de sua própria execução de CI.

Nenhuma migração, remoção de módulo, transferência real, geração de APK, merge ou deploy foi executado.

### 10.20 — Relação entre loja, administrador e login do cambista (31/12/2026)

A inspeção dos perfis e das rotas esclareceu parte do papel operacional de `Store`:

- O enum `UserRole` mantém os perfis `ADMIN`, `STORE_ADMIN` e `CASHIER`, além de `PLAYER`.
- O cadastro administrativo de loja cria o usuário `STORE_ADMIN` e associa o registro `Store`.
- A página `src/app/store/page.tsx` oferece ao administrador da loja o painel da unidade e o controle de acesso operacional das maquininhas.
- `src/app/api/store/terminals/route.ts` permite ao `STORE_ADMIN` criar um único usuário `CASHIER) vinculado à loja; a rota impede um segundo cadastro de acesso operacional para a mesma loja.
- `src/app/api/store/terminals/[terminalId]/route.ts` permite atualizar login/senha desse acesso.
- `src/app/cashier/page.tsx` usa o perfil `CASHIER`, e `src/app/api/cashier/remittances/route.ts` consulta as cobranças pelo ID desse usuário. O modelo atual, portanto, já implementa um login operacional único por loja, reutilizável nas maquininhas que usam essas credenciais.

**Divergência de responsabilidade a resolver:** a decisão operacional registrada para APE determina que o Administrador Geral cria o cambista e que o login único desse cambista pode ser utilizado em várias maquininhas. O código atual cria a loja e seu `STORE_ADMIN` pelo Administrador Geral, mas delega ao `STORE_ADMIN` a criação do login `CASHIER`. A cardinalidade de um único login operacional por loja é compatível com a decisão; o ator responsável por criar esse login não está alinhado. Antes de refatorar, decidir se `CASHIER` deve ser criado diretamente pelo Administrador Geral ou se `STORE_ADMIN` permanece como responsável autorizado. Não alterar permissões nem criar contas neste passo.

**Conclusão refinada do inventário:** o registro `Store` e a relação `Store → CASHIER` têm uso operacional real e não devem ser removidos sem substituição. A cobrança `StoreBilling` e a cobrança consolidada `CashierRemittanceCharge` são dois fluxos distintos; o segundo é o repasse atual aprovado. O painel financeiro antigo da loja precisa ser isolado/retirado depois de rastrear seus testes e dependências, sem remover o cadastro de loja, o login único do cambista, o vínculo de origem dos títulos ou o controle dos terminais.

Nenhuma permissão, conta, cobrança, chave Pix ou regra financeira foi alterada nesta etapa.

### 10.21 — Auditoria dos painéis de prêmios, cobrança de loja e chave Pix (31/12/2026)

**Painel de prêmios numéricos não pagos**

- `AdminUnpaidPrizeDashboard` não é apenas um indicador visual: consulta `GET /api/admin/prizes/summary` e expõe duas ações administrativas.
- A ação “Remover prêmio de teste” chama `POST /api/admin/prizes/[lineId]/discard`. A rota só admite registro de R$ 1,00 cuja apuração esteja inconsistente com o snapshot, exige confirmação do código do recibo, preserva a aposta e grava auditoria. Mantém bloqueios para pagamentos/transferências vinculados. Não é uma ação genérica para apagar prêmios legítimos.
- A ação “Registrar baixa” chama `POST /api/admin/prizes/expired/[lineId]/acknowledge`. A rota só registra revisão de prêmio já expirado, bloqueia solicitação tempestiva e pagamento/transferência existente, e grava auditoria. Não envia dinheiro, não cria transferência e não substitui o prazo de sete dias nem a destinação do prêmio expirado à plataforma.
- A rota de resumo calcula obrigações numéricas ainda não pagas, separa solicitações feitas e não feitas, identifica inconsistências e lista prêmios expirados pendentes de revisão. É um painel administrativo ativo, não um mecanismo de pagamento.
- Não remover esse painel como se fosse o antigo resgate de prêmios por loja. Antes de qualquer simplificação, preservar a consulta de obrigações e o registro auditável de expiração, e reavaliar separadamente se a remoção de prêmios de teste deve continuar exposta na interface operacional.

**Painel de indicadores de benefícios**

- `AdminBenefitsOverview` consulta contagens de cupons, ganhadores, resgates, expirados, lojas e soma `Coupon.platformFeeCents`. Parte dos indicadores é útil para acompanhamento do Pix Prêmio; a nomenclatura “taxas calculadas” e o agregado `platformFeeCents` pertencem ao modelo legado de cobrança de loja e não representam, por si só, a distribuição financeira atual 50/30/20.
- O painel precisa ser reformulado para exibir métricas APE derivadas dos registros canônicos atuais (vendas, prêmios, comissões e repasses), sem reutilizar `platformFeeCents` como se fosse receita da plataforma. Nenhum cálculo financeiro deve ser alterado sem definir a fonte de verdade e os testes correspondentes.

**Cobrança StoreBilling — fluxo legado separado**

- `createStoreBillingPixCharge` congela os cupons não vinculados a uma cobrança e gera QR Code estático Asaas com referência `meu-vale-pix-store-billing-...`. O valor é a soma de `Coupon.platformFeeCents`; a cobrança fica registrada em `StoreBilling` e os vínculos em `StoreBillingCoupon`.
- `src/app/api/store/billing/route.ts` confirma pagamentos por consulta ao Asaas e chama `releasePaidStoreBillingCounter`, que decrementa `Store.outstandingCouponCount` pelo número de cupons da cobrança. `StoreBillingManager` apresenta o QR Code e acompanha a confirmação.
- Esse ciclo é distinto do repasse aprovado de cambista: não usa `CashierRemittanceCharge`, não liquida o saldo CASH do fechamento, não usa Mercado Pago e não libera a comissão de 20% do cambista pelo serviço comum de repasse.
- O fluxo não deve ser reaproveitado para a APE como se fosse a cobrança do cambista. A decisão sobre desativá-lo deve ser acompanhada por retirada da UI/rotas e posterior limpeza de modelos/migrations somente após rastrear todos os consumidores, testes e dados. Não foi removido nem alterado nesta auditoria.

**Chave Pix da loja — alerta de validação de titularidade**

- `saveStorePixKey` salva a chave criptografada e mascarada com `validatedAt = null`; a própria documentação do serviço reconhece que validação de formato não prova titularidade.
- A criação administrativa em `src/app/api/admin/stores/route.ts`, entretanto, preenche `validatedAt` com a data atual quando o formulário recebe o checkbox `storePixKeyOwnershipConfirmed`. A atualização de chave em `src/app/api/admin/stores/[storeId]/route.ts` também deve ser tratada com a mesma cautela.
- A confirmação por checkbox é uma declaração do operador, não uma verificação técnica independente do titular da chave. Portanto, o indicador “Titularidade validada” pode superestimar o nível de comprovação existente. Antes de usar essa chave para qualquer transferência, remover a equivalência entre autodeclaração e validação independente, ou implementar verificação real e testada. A chave Pix da loja não deve ser confundida com a chave informada pelo ganhador no resgate público nem com a chave de pagamento do cambista.

**Decisões de continuidade:**

1. Preservar o painel de obrigações/prêmios numéricos, mas separar suas funções de auditoria e correção de dados de teste.
2. Reformular `AdminBenefitsOverview` para métricas APE e retirar indicadores baseados no financeiro legado.
3. Desativar primeiro a interface e os pontos de entrada de `StoreBilling` somente após confirmar a decisão operacional; manter modelos e histórico até migração/limpeza controlada.
4. Não usar `StorePixKey.validatedAt` como prova independente de titularidade quando o único fundamento for checkbox administrativo.
5. Em etapa posterior, alinhar a criação do usuário `CASHIER` à decisão de que o Administrador Geral cria o cambista, preservando um login único compartilhado entre maquininhas.

Nenhuma rota, modelo, chave, permissão, registro financeiro ou transferência foi alterado nesta etapa.

### 10.22 — Unificação do cadastro e da Área do Vendedor (31/12/2026)

**Decisão operacional aprovada pelo responsável do produto:** a unidade de acesso e de operação é o **Vendedor**. Os termos e perfis separados de loja, dono de loja, MEI e cambista deixam de representar entidades ou áreas operacionais distintas. “Vendedor” é a denominação única, aplicável tanto a quem opera em estabelecimento comercial quanto a quem atua como cambista.

**Cadastro e autenticação**
- Somente o Administrador Geral cria o cadastro do Vendedor e define/fornece login e senha.
- Cada Vendedor possui uma identidade de usuário única. O login pode ser usado em quantas maquininhas forem necessárias, sem cadastro, associação ou vínculo de propriedade com cada equipamento.
- Compras, vendas, comissões, carteira digital, repasses, cobranças de fechamento, bloqueios e histórico são consultados e calculados pelo ID do usuário Vendedor. A troca de maquininha não cria outra carteira nem separa movimentações.
- Não existe usuário administrador de loja (STORE_ADMIN) nem segundo login operacional (CASHIER) subordinado a uma loja. O antigo fluxo de criação de acesso por STORE_ADMIN deve ser substituído por cadastro direto do Vendedor pelo Administrador Geral.

**Acesso e produtos**
- O login do Vendedor habilita os dois produtos, Pix Prêmio e Super Sena, por padrão.
- Na interface inicial da maquininha, o Vendedor escolhe o produto que deseja operar. Pode alternar entre produtos ou operar ambos, sem liberação individual por loja, terminal ou produto.
- A escolha do produto não altera a identidade do usuário, a carteira nem o histórico consolidado. As regras próprias de emissão, sorteio e premiação continuam isoladas por produto.

**Área do Vendedor — escopo deliberadamente mínimo**
1. Operação dos produtos Pix Prêmio e Super Sena na tela inicial.
2. Consulta de valores e movimentações próprias, incluindo vendas, comissão, valores de repasse e estado do fechamento.
3. Visualização/geração do QR Code Pix Mercado Pago para quitação integral do valor arrecadado em dinheiro no fechamento.
4. Consulta e solicitação de saque da comissão disponível na carteira digital, conforme fluxo de saque já aprovado.

Não haverá painel de dono de loja, cadastro de estabelecimento, gestão de terminais, chave Pix da loja, cobrança StoreBilling, histórico administrativo de cupons por loja ou funções de gestão de unidade na Área do Vendedor. O Vendedor não administra outros usuários nem cria logins.

**Consequências técnicas a implementar**
- Substituir a hierarquia Store → STORE_ADMIN → CASHIER por cadastro direto do usuário Vendedor pelo Administrador Geral.
- Unificar o perfil de autenticação operacional em um único papel de Vendedor (o nome interno do enum pode ser alterado para SELLER, desde que todas as rotas, sessões, testes e permissões sejam migrados de forma consistente).
- Remover a dependência de User.storeId para autenticação, operação, autorização e consulta financeira do Vendedor. Os registros de vendas e comissões devem permanecer ligados ao ID canônico do usuário.
- Remover páginas, APIs e componentes de administração de loja e o fluxo legado StoreBilling, StorePixKey e terminais subordinados, após migrar os consumidores ativos e seus testes.
- Preservar a atribuição histórica dos títulos e registros financeiros já existentes; não apagar ou reescrever histórico financeiro em massa. Como o banco de desenvolvimento foi definido como novo/vazio, a estratégia de schema/migration deve refletir esse estado sem introduzir dependência de dados legados.
- Garantir que a carteira, os repasses e as consultas usem a identidade do Vendedor e sejam independentes da maquininha física. A cobrança de dinheiro CASH no fechamento continua integral, com Pix como fluxo principal e baixa manual presencial pelo Administrador Geral na mesma cobrança.
- Não introduzir autorização por produto nem por equipamento: ambos os produtos ficam habilitados para todo Vendedor ativo. A escolha na tela inicial é uma decisão de navegação/operação, não um vínculo permanente.

**Inventário inicial confirmado na branch**
- O código atual ainda tem UserRole.STORE_ADMIN e UserRole.CASHIER, User.storeId, Store.adminUserId, StoreBilling, StorePixKey, APIs /api/admin/stores, /api/store/*, página /store e componentes src/components/store/*.
- O Administrador Geral ainda usa AdminStoreManager para cadastrar loja e administrador; esse formulário pede nome de estabelecimento, dados de administrador, chave Pix da loja e credenciais. Isso deve virar cadastro direto e único de Vendedor.
- A página /store e o perfil STORE_ADMIN existem como área separada. O login da maquininha é atualmente CASHIER, criado pelo STORE_ADMIN, com vínculo a storeId. Esse fluxo contraria a nova decisão.
- A rota /api/cashier/remittances já filtra as cobranças pelo ID do usuário autenticado, e as compras/comissões usam o ID do operador. Esses vínculos por usuário são a base correta a preservar.
- O fluxo antigo StoreBilling (Asaas e Coupon.platformFeeCents) é distinto do repasse CASH atual (CashierRemittanceCharge, Mercado Pago). Deve ser retirado da operação, sem reaproveitá-lo como cobrança do Vendedor.
- A tela e a API do Vendedor devem consolidar os dados financeiros do usuário sem depender de Store, terminal ou loja. A carteira de comissão deve continuar única e os saques devem usar o fluxo comum de carteira já existente.

**Ordem de execução e salvaguardas**
1. Mapear todas as referências a STORE_ADMIN, CASHIER, storeId, Store, StoreBilling, StorePixKey e /api/store em código, schema, migrations, testes, documentação e interface.
2. Definir o modelo canônico de Vendedor e os contratos das APIs de cadastro, painel e autenticação; confirmar que vendas, comissões, remessas e saques continuam por usuário.
3. Migrar o cadastro do Administrador Geral para criar diretamente um Vendedor com credenciais e status, removendo dados obrigatórios de estabelecimento e chave Pix da loja.
4. Migrar login da maquininha e autorização para o perfil único; validar reutilização simultânea do mesmo login em várias maquininhas e consistência de carteira/histórico.
5. Simplificar a Área do Vendedor ao escopo aprovado e integrar nela consulta de valores, repasse CASH/QR Code Pix e saque de comissão.
6. Retirar páginas, componentes, rotas e modelos exclusivos de loja e StoreBilling depois de provar que não há consumidores ativos. Manter registros de auditoria e histórico financeiro necessários.
7. Atualizar testes unitários, de rota, integração PostgreSQL e CI. Não executar merge, deploy, gerar APK, alterar produção ou realizar transferências reais.

Esta seção registra a decisão e o plano de migração. **A remoção de loja/cambista do código ainda não está concluída por esta atualização documental**; nenhum modelo, permissão, conta, dado financeiro ou rota foi alterado nesta etapa.


### 10.23 — Chave Pix de saque pré-cadastrada do Vendedor (31/12/2026)

Decisão aprovada:
- O Administrador Geral informa e cadastra a chave Pix de recebimento durante a criação do Vendedor.
- A chave Pix pertence ao cadastro do Vendedor (identidade/usuário), nunca à maquininha, loja ou sessão do dispositivo.
- A chave deve ser armazenada protegida em repouso (criptografia autenticada), com tipo e versão mascarada para exibição. A chave completa não deve ser retornada à interface após o cadastro nem registrada em logs/auditoria.
- A solicitação de saque da comissão disponível usa exclusivamente a chave pré-cadastrada no servidor. O endpoint de saque não aceita chave Pix nem tipo de chave enviados pelo cliente.
- A Área do Vendedor exibe apenas a chave mascarada e informa quando não há chave cadastrada; sem chave válida, o saque é bloqueado com mensagem clara.
- Somente o Administrador Geral pode cadastrar ou alterar a chave Pix. A alteração deve validar tipo/formato, atualizar os dados protegidos e gerar evento de auditoria sem incluir a chave em texto puro.
- A chave pré-cadastrada é destinada ao saque da comissão do Vendedor. Não altera o fluxo de pagamento dos títulos nem a cobrança integral do repasse de vendas CASH via Mercado Pago.

**Estado de implementação:** decisão registrada; o código ainda precisa ser alterado para que o cadastro direto do Vendedor, o armazenamento protegido da chave e o saque sem entrada de chave na maquininha estejam integrados e cobertos por testes. Não considerar esta regra implementada até a conclusão desses itens e validação da CI.

### 10.24 — Adequação da Área do Jogador e dos fluxos Super Sena (31/12/2026)

Decisão aprovada:
- A APE é uma única plataforma, com uma única autenticação e dois perfis de área: **Área do Jogador** e **Área do Vendedor**. Não existem áreas, contas ou experiências separadas por produto.
- Depois de autenticar, o Jogador tem acesso aos dois produtos, **Pix Prêmio** e **Super Sena**, dentro da mesma Área do Jogador. A existência histórica de uma área de jogador no Super Sena não significa que haverá jogador exclusivo desse produto.
- Da mesma forma, depois de autenticar, o Vendedor tem acesso aos dois produtos, **Pix Prêmio** e **Super Sena**, dentro da mesma Área do Vendedor e da mesma identidade operacional. Não há vendedor, login, carteira ou área separados por produto.
- A Área do Jogador apresenta, em uma experiência unificada, as participações/compras, títulos ou números, grupos/rodadas, resultados, prêmios apurados, situação de resgate/transferência e históricos dos dois produtos. Os dados devem identificar a origem do produto quando necessário, sem duplicar identidade, autenticação ou infraestrutura.
- A Área do Vendedor oferece operação dos dois produtos e consulta consolidada de valores, vendas, comissões, repasses, fechamentos, carteira e saques. A seleção de Pix Prêmio ou Super Sena determina somente a operação/tela específica do produto; não cria vínculo ou autorização independente por produto, loja ou maquininha.
- Identidade do usuário, autenticação, perfil, histórico, carteira quando aplicável, consultas, resgates e serviços financeiros pertencem à arquitetura comum da APE. Não criar uma segunda plataforma, uma área exclusiva do Super Sena ou fluxos financeiros paralelos.
- O Jogador consulta somente seus próprios dados, respeitando autorização por usuário e privacidade. Não deve ver controles internos do Vendedor, fechamento, repasse ou comissão.
- Prêmios dos dois produtos são resgatados exclusivamente por QR Code e transferência Pix, com chave informada pelo próprio jogador no fluxo de resgate, confirmação canônica do provedor, idempotência e conciliação. O prazo é de sete dias corridos após a publicação do resultado. Não há entrega externa nem pagamento de prêmio em espécie.
- Permanecem específicas por produto somente as regras de emissão/participação, sorteio, apuração e elegibilidade de prêmio. No Super Sena, isso inclui rodadas, número de seis algarismos, categorias dezena/centena/milhar/quina/sena, multiplicadores aprovados e pagamento apenas da categoria de maior precisão acertada. No Pix Prêmio, permanecem suas regras próprias de grupos, títulos e ganhadores.

**Auditoria inicial da branch:** src/app/player/page.tsx atualmente redireciona para /login e está marcado como página aposentada; portanto, a Área do Jogador unificada ainda não está implementada nessa branch. src/components/purchases/numeric-game-purchase-form.tsx é uma interface de operação de compra usada pelo Vendedor, não substitui a Área do Jogador. A consulta e o resgate público de cupom Pix Prêmio também não substituem a área autenticada e o histórico unificado do Jogador. É necessário mapear modelos, APIs e serviços dos dois produtos antes de construir/reativar a área.

**Estado de implementação:** a decisão de unificação está registrada; nenhuma tela ou fluxo da Área do Jogador foi alterado nesta atualização documental. Não considerar a Área do Jogador ou a integração completa das duas áreas implementadas até que os fluxos de ambos os produtos estejam integrados e cobertos por testes de autorização e regressão.


### 10.25 — Novo fluxo de compra nas Áreas do Jogador e do Vendedor (31/12/2026)

**Decisão aprovada: as interfaces de compra atuais do Super Sena devem ser substituídas.** A unificação da plataforma não significa que as telas visuais dos dois produtos sejam idênticas. Cada produto pode manter a apresentação e os dados específicos necessários, mas a interação de compra, os meios de pagamento, a confirmação e a emissão do título devem seguir o fluxo canônico comum descrito abaixo.

**1. Remoção da experiência antiga de compra numérica**
- Remover da experiência operacional antiga do Super Sena o formulário extenso de preenchimento manual/automático de números, seleção de quantidade de jogos, combinações e opções de pagamento específicas daquele fluxo.
- Não transportar esse formulário antigo para a nova Área do Jogador nem mantê-lo como um caminho alternativo de compra do Vendedor.
- As regras de participação, numeração, sorteio e apuração do Super Sena continuam no domínio e nos serviços necessários; o que será retirado é a antiga interface/experiência de compra que não corresponde ao novo processo.
- A interface de cada produto deve apresentar sua própria identificação e contexto, mas a ação de compra deve ser simples e conectada aos mesmos serviços canônicos de pagamento e emissão da APE.

**2. Compra na Área do Vendedor**
- O Vendedor escolhe Pix Prêmio ou Super Sena e aciona o botão de compra/geração do título daquele produto.
- Para pagamento por **PIX**, o sistema cria a cobrança no Mercado Pago e apresenta o QR Code e o código copia e cola. O título digital só é emitido/liberado depois da confirmação válida do pagamento recebida e processada pelo webhook/serviço canônico no servidor.
- Para pagamento em **DINHEIRO**, o Vendedor aciona a opção correspondente e recebe uma confirmação explícita perguntando se recebeu o valor em espécie e se deseja realmente emitir o título. Somente após confirmar essa declaração o servidor registra a compra CASH e emite/libera o título digital.
- A confirmação de dinheiro é uma declaração operacional do Vendedor, com autenticação, registro de auditoria e idempotência. Não deve ser confundida com webhook nem com confirmação de pagamento Pix.
- Não emitir título apenas porque um QR Code foi criado, exibido ou escaneado. A emissão Pix depende da confirmação canônica do servidor.

**3. Compra na Área do Jogador**
- O Jogador escolhe Pix Prêmio ou Super Sena dentro da mesma Área do Jogador e aciona o botão de compra correspondente.
- A interface oferece **PIX** e **saldo da carteira/conta do próprio Jogador**, mas a opção de saldo só aparece quando existe saldo disponível suficiente para cobrir integralmente a compra. Se não houver saldo suficiente, a única opção apresentada é PIX.
- No pagamento por PIX, gerar e apresentar QR Code/copia e cola Mercado Pago. O título digital só é emitido/liberado depois da confirmação válida do webhook/serviço canônico no servidor.
- No pagamento com saldo, reservar e debitar o valor de forma transacional e idempotente no servidor. O título digital só é emitido/liberado após a confirmação bem-sucedida do débito na mesma operação transacional ou mecanismo equivalente com consistência garantida.
- O Jogador não possui opção de pagamento em dinheiro na própria área. O fluxo CASH permanece exclusivo da operação do Vendedor.
- O saldo considerado é o saldo disponível do próprio Jogador, nunca saldo de comissão do Vendedor ou carteira de outra identidade. Não permitir saldo negativo, débito parcial ou emissão se a reserva/débito falhar.

**4. Comportamento compartilhado e diferenças legítimas**
- O fluxo de compra deve ser implementado por serviços canônicos compartilhados, com identificação do produto e do perfil/ator autenticado. Não duplicar integrações Mercado Pago, lógica de webhook, idempotência, ledger, confirmação ou emissão financeira por produto.
- Para ambos os produtos, o resultado confirmado da compra é um título digital associado ao Jogador/compra e identificável no histórico da Área do Jogador. A operação feita pelo Vendedor também deve ser rastreável ao Vendedor e permitir que o Jogador consulte a participação/título na sua área, conforme a identidade e os dados de titularidade registrados na compra.
- Os dados próprios de cada produto — por exemplo, número/grupo do Pix Prêmio e número/rodada/categorias do Super Sena — continuam distintos e são gerados pelo respectivo serviço de domínio. A interface não deve pedir ao usuário os antigos parâmetros de jogo do Super Sena se eles deixaram de fazer parte da regra de compra aprovada.
- O título digital não pode ser apresentado como emitido/confirmado antes de PIX confirmado pelo provedor, saldo debitado com sucesso ou confirmação explícita válida de recebimento CASH pelo Vendedor.
- Todas as modalidades precisam de proteção contra duplo clique, repetição de requisição, webhook duplicado, concorrência de saldo, falha entre cobrança e emissão e tentativas de emissão sem pagamento confirmado.

**5. Testes e critérios de aceite**
- Vendedor: Pix Prêmio PIX, Super Sena PIX, Pix Prêmio CASH com confirmação explícita e Super Sena CASH com confirmação explícita.
- Jogador: Pix Prêmio PIX, Super Sena PIX, Pix Prêmio com saldo suficiente e Super Sena com saldo suficiente.
- Saldo insuficiente, saldo inexistente, saldo bloqueado ou reserva concorrente: opção de saldo não deve ser oferecida ou a operação deve ser recusada com segurança; nenhum título é emitido.
- PIX pendente, expirado, rejeitado, webhook duplicado ou não autenticado: nenhum título é emitido antes da confirmação válida.
- CASH sem confirmação explícita: nenhuma compra/título é criado.
- Confirmar que os títulos dos dois produtos aparecem no histórico unificado do Jogador e que o registro de operação do Vendedor permanece ligado à identidade do Vendedor.
- Cobrir idempotência, transações, ledger, concorrência, autorização por perfil e regressões com testes unitários, de API e PostgreSQL.

**Estado de implementação:** esta seção registra a nova especificação. A remoção do formulário antigo do Super Sena e a implementação dos fluxos novos nas duas áreas ainda precisam ser executadas e validadas. Não considerar a mudança concluída por estar documentada.


### 10.26 — Primeira implementação da confirmação explícita de venda em dinheiro (31/12/2026)

**Implementado no commit `33a94ac245818d2a71c8502d3c42ad85234f0b72`:**
- Na operação Super Sena do Vendedor, selecionar DINHEIRO agora abre uma confirmação explícita antes de enviar a requisição. A confirmação informa que o Vendedor declara ter recebido integralmente o valor e que a ação emitirá o título digital.
- Na operação CASH do Pix Prêmio, o botão de emissão também abre confirmação explícita de recebimento integral antes de chamar a API.
- As APIs `POST /api/cashier/purchases/cash` e `POST /api/cashier/coupons` agora exigem `confirmCashReceived: true` no payload. Requisições sem essa confirmação são rejeitadas pela validação estrita.
- A confirmação é uma declaração autenticada do Vendedor, não uma confirmação de provedor. O título segue os serviços transacionais existentes do produto; para Super Sena, a alocação pode continuar pendente se não houver rodada válida naquele instante.
- Nenhuma operação real, pagamento, transferência, APK, merge ou deploy foi executado.

**Limites e lacunas identificados durante a continuidade da auditoria:**
- O componente `src/components/purchases/numeric-game-purchase-form.tsx` já está atualmente reduzido a uma compra de um único bilhete Super Sena de R$ 5,00, com número de seis algarismos gerado no servidor e escolha PIX/DINHEIRO. Não contém mais controles visuais de preenchimento manual, geração automática escolhida pelo usuário ou quantidade de jogos. Ainda assim, a experiência de compra permanece em um componente/endpoint próprios do Super Sena e não está integrada a um componente/serviço canônico de compra compartilhado com Pix Prêmio.
- Pix Prêmio PIX e Super Sena PIX continuam em endpoints e serviços de criação distintos; o webhook Mercado Pago e o serviço de confirmação são compartilhados em parte, mas os serviços de emissão e os estados/títulos continuam específicos. A consolidação precisa ser feita sem misturar as regras de grupo/numeração do Pix Prêmio com rodada/número/categorias do Super Sena.
- A Área do Jogador não tem autenticação utilizável na branch: `src/app/api/auth/login/route.ts` rejeita o papel PLAYER, não foi encontrada rota de login de jogador e `src/app/player/page.tsx` redireciona para `/login`.
- Não foram encontradas APIs de jogador para iniciar compra PIX, pagar com saldo, consultar status da compra ou listar os títulos/participações dos dois produtos. Embora `Purchase.playerId`, `PaymentMethod.WALLET` e `LedgerEntry` existam no schema, a presença desses campos não comprova um fluxo funcional de compra com carteira.
- O fluxo de saque atual `src/app/api/cashier/wallet/route.ts` é exclusivo do CASHIER e ainda aceita chave Pix enviada pelo cliente. Não deve ser reutilizado como carteira do Jogador nem considerado alinhado à decisão de chave pré-cadastrada do Vendedor.
- A confirmação explícita de CASH foi implementada nos dois formulários de Vendedor e exigida nas respectivas APIs, mas ainda precisa de testes automatizados de rota/UI e validação completa da CI.

**Próximas etapas técnicas obrigatórias:**
1. Criar autenticação e área do Jogador sem duplicar a identidade ou sessão APE, permitindo o papel PLAYER e mantendo redirecionamento por perfil.
2. Implementar API/serviço comum de compra com ator autenticado, produto e método PIX/WALLET/CASH permitido pelo perfil; manter CASH exclusivo do Vendedor e WALLET exclusivo do Jogador.
3. Integrar compra PIX dos dois produtos ao mesmo contrato de checkout Mercado Pago e ao mesmo fluxo de webhook/confirmação idempotente, mantendo emissão específica por produto.
4. Implementar débito transacional do saldo disponível do Jogador com ledger, bloqueio de saldo insuficiente, concorrência e idempotência; não emitir título antes de débito confirmado.
5. Implementar histórico do Jogador com participações/títulos dos dois produtos, resultados e estado de prêmio/resgate, filtrado pelo próprio userId.
6. Substituir os componentes de venda do Vendedor por uma experiência simples compartilhada de escolha de pagamento e confirmação, sem remover os serviços de domínio específicos dos produtos.
7. Adicionar testes de rota, serviços e PostgreSQL para todos os fluxos e executar a CI completa antes de considerar a mudança validada.

**Validação:** não foi localizado workflow de CI associado ao commit `33a94ac` no retorno consultado. Portanto, a alteração ainda não está validada por CI. O estado do código deve ser considerado parcial.


### 10.27 — Estado real da Área do Jogador e bloqueios da integração Pix Prêmio (31/12/2026)

**Implementado na branch `feature/meu-vale-pix-desenvolvimento`:**
- A autenticação e a sessão passaram a aceitar o perfil `PLAYER`; a rota `/player` exige esse perfil e apresenta a Área do Jogador.
- A API `GET /api/player/purchases` lista somente compras cujo `playerId` corresponde ao usuário autenticado, incluindo dados de pagamento e participações/linhas do Super Sena.
- A API `POST /api/player/purchases` cria uma compra PIX do Super Sena para o jogador autenticado, com chave de idempotência e checkout Mercado Pago. O título/participação não é considerado confirmado apenas pela criação do QR Code.
- A interface mostra imediatamente os dois produtos APE, **SUPER SENA** e **PIX PRÊMIO**, em cartões responsivos.
- O cartão Pix Prêmio permanece explicitamente indisponível para compra na Área do Jogador. Não existe ainda um caminho funcional de compra direta desse produto pelo perfil PLAYER.
- Os testes da API de compras do Jogador foram adicionados. O workflow `APE quality checks` concluiu com sucesso no commit `5a4ec04f3b39c0737636cc549df97264ce6b1d4a`. O workflow também concluiu com sucesso no commit de interface `d5c7404659e8af0acdcbd0e2a02fa6162d8a5a34`.

**Bloqueio de domínio identificado para Pix Prêmio PLAYER:**
- O serviço atual `issueCouponInTransaction` só aceita emissor `CASHIER` ativo vinculado a `Store`.
- O modelo `Coupon` exige `storeId` e não possui vínculo de titularidade com `Purchase` ou com `PLAYER`. O modelo `CouponPayout` também exige `storeId`.
- A emissão Pix Prêmio atual deriva o cupom de uma compra do Vendedor; a confirmação canônica em `confirmPixPayment` exige `cashierId` para `PIX_PREMIO`.
- Portanto, não é correto simplesmente reutilizar a rota de compra do Vendedor, atribuir uma loja artificial ao jogador ou liberar a interface antes de corrigir titularidade, emissão, histórico e resgate. Isso criaria associação incorreta de propriedade e poderia comprometer o resgate do prêmio.
- A correção deve introduzir vínculo canônico entre compra, jogador e título Pix Prêmio, eliminar a dependência obrigatória de loja para títulos adquiridos diretamente pelo jogador e adaptar o fluxo de resgate/transferência Asaas para o titular jogador, preservando o fluxo de títulos vendidos pelo Vendedor. A migração deve ser compatível com o banco novo e não pode criar dados fictícios de loja.

**Próximas etapas técnicas:**
1. Definir e implementar o vínculo persistente `Purchase`–`Coupon` e titularidade `PLAYER`, com migração Prisma e constraints adequadas.
2. Refatorar a emissão Pix Prêmio para aceitar os atores permitidos sem exigir `Store` para compra direta do Jogador; manter fila global, snapshot imutável e split aplicável ao tipo de venda.
3. Adaptar resgate Pix Prêmio para validar titularidade e prazo de sete dias e transferir via Asaas, sem exigir `storeId` para prêmio pertencente a jogador.
4. Atualizar confirmação de pagamento para emitir título Pix Prêmio tanto para compra direta do Jogador quanto para compra do Vendedor, com idempotência e transação.
5. Completar histórico autenticado de títulos/grupos/prêmios Pix Prêmio e adicionar testes de autorização, concorrência, webhook e resgate.
6. Implementar WALLET do Jogador somente depois de definir e testar ledger/reserva/débito transacional próprios do PLAYER; não reutilizar a carteira de comissão do Vendedor.
7. Manter o cartão Pix Prêmio desabilitado até a conclusão desses itens e CI verde.

**Estado:** a Área do Jogador apresenta os dois produtos, mas apenas o checkout PIX do Super Sena está disponível. A integração de compra e resgate Pix Prêmio para PLAYER e o pagamento por carteira continuam pendentes. Nenhum merge, deploy, APK ou pagamento real foi executado.


### 10.28 — Auditoria aprofundada de titularidade e liquidação do Pix Prêmio (31/12/2026)

**Verificações de código realizadas após a seção 10.27:**
- `src/modules/benefits/issue-coupon.ts`: `issueCouponInTransaction` exige usuário `CASHIER` ativo com `storeId`, bloqueia/atualiza limite da loja e grava `Coupon.storeId` e `issuedById`. A função de emissão não recebe `purchaseId` nem `playerId`; a idempotência atual está baseada em chave de emissão do pagamento.
- `src/modules/payments/confirm-payment.ts`: a ramificação `PIX_PREMIO` exige `paymentMethod === PIX`, provedor Mercado Pago e `purchase.cashierId`; em seguida emite o cupom usando o caixa como emissor. A compra do Super Sena segue outra ramificação. A transação compartilhada e a confirmação canônica devem ser preservadas, mas a ramificação Pix Prêmio precisa reconhecer a compra do Jogador.
- `prisma/schema.prisma`: `Coupon` exige `storeId` e `issuedById`, não tem `purchaseId` nem `playerId`. `CouponPayout` e `CouponPayoutReceipt` também exigem `storeId`. `CouponBatch.storeId` já é opcional, e a fila global usa `CouponQueueState` com estado global; portanto, o bloqueio principal para compra direta não é a fila, mas a titularidade, emissão, cobrança e liquidação.
- `src/modules/benefits/start-coupon-pix-payout.ts`: a função exige `storeId`, compara esse valor com `coupon.storeId` e autoriza ator público ou ator da loja. O resgate do ganhador aceita chave Pix fornecida para aquela solicitação e usa Asaas; a transferência é reservada antes da chamada externa, com tentativa persistida e reconciliação. A proteção contra transferência duplicada e a conciliação devem ser mantidas.
- `src/app/api/public/coupons/[publicCode]/payout/route.ts`: a rota pública busca `coupon.storeId` e passa esse valor ao serviço de resgate. `src/app/api/public/coupons/[publicCode]/route.ts` expõe dados públicos mínimos do título, mas não verifica sessão nem titularidade. A Área do Jogador precisa de rota autenticada própria para apresentar seus títulos e iniciar resgate em nome do titular, sem remover o caminho público já usado pelos títulos do Vendedor.
- `src/app/api/admin/coupons/route.ts`: o monitor administrativo filtra por `storeId` e apresenta a loja associada. Ao tornar a associação opcional, a listagem precisa distinguir título de venda do Vendedor e compra direta do Jogador, sem perder a rastreabilidade administrativa.
- `src/app/api/cashier/coupons/pix/route.ts`: compra Pix do Vendedor cria `Purchase` com `cashierId`, `productCode: PIX_PREMIO` e Mercado Pago. Esse caminho deve continuar válido e continuar gerando comissão do Vendedor quando o Vendedor for o responsável pela venda.

**Divergência econômica que exige correção antes de suportar novos canais:**
- `calculatePrizeAllocationCents` calcula 50% para o fundo de prêmios, 30% para a plataforma e atribui os 20% restantes a `bankReservedCents`.
- `confirmPixPayment` também cria `CashierCommission` de 20% para compras Pix Prêmio feitas por Vendedor. Assim, o modelo atual registra simultaneamente a reserva de 20% no lote e a comissão de 20% no ledger/fechamento do Vendedor. A semântica e a origem do saldo reservado precisam ser reconciliadas para impedir dupla contabilização ou classificar incorretamente os 20%.
- A regra aprovada de 50%/30%/20% deve permanecer como snapshot explícito por modalidade/origem da venda. Compra direta do Jogador não pode receber comissão de Vendedor inexistente, nem atribuir essa comissão a um Vendedor fictício. O código e os testes devem distinguir a parcela econômica da comissão efetivamente devida e o destino contábil do saldo sem Vendedor.

**Plano de implementação derivado da auditoria:**
1. Modelar `Coupon.purchaseId` como vínculo único e obrigatório para títulos originados de compras APE, preservando títulos históricos se houver necessidade de migração compatível; derivar o titular pelo `Purchase.playerId` e manter `cashierId` para rastrear venda de Vendedor. Avaliar nulabilidade temporária somente se exigida pelos registros históricos existentes.
2. Tornar a associação com `Store` opcional apenas nas entidades em que compra direta do Jogador não possui loja (`Coupon`, `CouponPayout` e `CouponPayoutReceipt`), mantendo constraints e índices para vendas originadas por Vendedor. Auditar todos os consumidores antes de aplicar a migração.
3. Separar a emissão de cupom do requisito de `CASHIER`: permitir compra `PLAYER` sem loja, sem comissão de Vendedor e sem bypass de autenticação; manter a emissão de Vendedor vinculada ao `cashierId` e à loja real.
4. Atualizar confirmação do Mercado Pago para emitir exatamente um cupom por compra Pix Prêmio confirmada, com idempotência ligada ao `purchaseId`; a confirmação do pagamento e a emissão devem permanecer na mesma transação.
5. Criar endpoints autenticados do Jogador para consultar seus títulos Pix Prêmio e solicitar resgate; verificar `Purchase.playerId === session.user.id`, título ganhador, prazo de sete dias e inexistência de payout duplicado. Preservar o fluxo público para os títulos do Vendedor.
6. Atualizar recibos, monitor administrativo, consultas de histórico, reconciliação Asaas, testes de integração PostgreSQL e fixtures para aceitar títulos sem loja sem relaxar a autorização.
7. Resolver a classificação econômica dos 20% antes de liberar compras diretas; não lançar comissão de Vendedor sem Vendedor, não duplicar reserva e não alterar silenciosamente o split.
8. Somente após a conclusão dos fluxos PIX de ambos os produtos, avançar para WALLET do Jogador com débito/ledger transacional, idempotência e concorrência.

**Estado:** esta rodada ampliou a auditoria e registrou os bloqueios concretos, mas não alterou o schema nem os fluxos de produção. A compra direta Pix Prêmio pelo Jogador continua desabilitada. Nenhum pagamento, transferência, merge, deploy ou APK foi executado.


### 10.29 — Mapa de dependências para a migração Coupon–Purchase (01/01/2027)

Foi feita uma segunda varredura dos consumidores de `Coupon.storeId` e `Coupon.issuedById` na branch. A migração não deve ser aplicada isoladamente ao schema porque os campos alimentam rotas, consultas e operações financeiras existentes.

**Consumidores identificados que precisam ser tratados na mesma alteração coordenada:**
- Emissão e idempotência: `src/modules/benefits/issue-coupon.ts` (criação, replay e conflito de emissão), `src/modules/benefits/create-cash-pix-premio-purchase.ts` (invariantes da venda CASH) e `src/modules/payments/confirm-payment.ts` (confirmação PIX).
- Resgate e transferência: `src/modules/benefits/start-coupon-pix-payout.ts` (validação de loja, reserva, payout, tentativa e auditoria), `src/app/api/public/coupons/[publicCode]/payout/route.ts` (fluxo público do QR Code), `src/app/api/admin/coupon-payouts/[payoutId]/retry/route.ts` (reenvio administrativo após estado terminal) e rotas de atualização/reconciliação do payout.
- Consulta e operação: `src/app/api/admin/coupons/route.ts`, `src/app/api/cashier/coupons/route.ts`, `src/app/api/cashier/coupons/[publicCode]/route.ts`, `src/app/api/store/coupons/route.ts` e componentes administrativos/Vendedor/loja que exibem título, loja, comissão, cobrança ou resgate.
- Testes: `src/modules/benefits/issue-coupon.test.ts`, `src/modules/benefits/issue-coupon.postgres.integration.test.ts`, `src/modules/benefits/coupon-payments-load.postgres.integration.test.ts`, `src/modules/payments/confirm-pix-premio.test.ts` e testes de rotas de resgate/consulta.

**Conclusão técnica adicional:**
- A fila de sorteio global já usa `CouponBatch.storeId = null` e `CouponQueueState` global; a entrada do Jogador pode reutilizar essa fila transacional, sem criar fila ou sorteio paralelo.
- O caminho público atual do QR Code obtém `coupon.storeId` e o passa ao serviço de payout. Ao permitir título sem loja, essa rota deve continuar atendendo os títulos de Vendedor, mas não pode transformar ausência de loja em autorização implícita. Para título vinculado a `Purchase.playerId`, a autorização deve ser comprovada pela sessão do Jogador em endpoint próprio.
- A emissão CASH do Vendedor valida `issuedById` e usa o vínculo com loja para conferir o título. A mudança deve manter esses invariantes no caminho CASH; somente compras com `Purchase.playerId` e sem `cashierId` poderão seguir o caminho de emissão direta do Jogador.
- `CouponPayout` e `CouponPayoutReceipt` precisam manter rastreabilidade da origem e do ator solicitante mesmo quando `storeId` for nulo. O retry administrativo não deve depender de `storeId` para transferir um prêmio já reservado; deve depender do payout e da tentativa persistida, preservando idempotência e conciliação Asaas.

**Sequência de entrega:** schema + migração SQL e relações Prisma; emissão ligada a `Purchase` e teste de idempotência; confirmação PIX para PLAYER e CASHIER; rotas autenticadas de histórico/resgate; compatibilidade das rotas públicas e administrativas; testes PostgreSQL e CI. A migração só será considerada completa quando todos os consumidores listados compilarem e os testes cobrirem compra direta, venda de Vendedor, resgate, retry e concorrência.

**Estado:** esta etapa concluiu o mapa de dependências. Nenhuma alteração de schema ou fluxo financeiro foi feita neste commit; não se declara compra direta Pix Prêmio implementada. O cartão do produto permanece desabilitado até a entrega coordenada.


### 10.30 — Verificação complementar do schema e da rota de resgate do Jogador (01/01/2027)

Esta verificação complementa e corrige a descrição estrutural das seções 10.28 e 10.29 com base no estado atual da branch.

**Estado real do schema Prisma consultado nesta data:**
- `Coupon.storeId` já é opcional (`String?`), e `Coupon.purchaseId` já existe como opcional e único (`String? @unique`). Portanto, não é correto afirmar que o modelo atual de `Coupon` exige loja ou que não possui vínculo com `Purchase`.
- A relação `Coupon.purchase` já existe. O modelo `Purchase` contém `playerId` opcional e relação `player`, de modo que o schema já consegue representar estruturalmente um título ligado a uma compra de Jogador. Isso, isoladamente, não prova que a emissão, confirmação de pagamento, histórico ou resgate implementem e validem essa titularidade.
- `CouponPayout.storeId` continua obrigatório (`String`) e a relação com `Store` é obrigatória. `CouponPayoutReceipt.storeId` também continua obrigatório e relacionado a `Store`. Esses dois modelos ainda impedem a representação completa de um payout/recibo de compra direta sem loja.
- `CouponPayoutTransferAttempt` guarda a tentativa e a referência do payout, mas não possui vínculo independente com `Store`; a origem precisa continuar rastreável no payout e nos eventos de auditoria.

**Rotas de Jogador verificadas na árvore `src/app/api/player`:**
- Foram encontrados `GET/POST /api/player/pix-premio/purchases` e `GET/POST /api/player/purchases`.
- Não foi encontrada nessa árvore uma rota de payout/resgate de título Pix Prêmio autenticada para o Jogador.
- `POST /api/public/coupons/[publicCode]/payout` continua sendo a rota pública existente. Ela rejeita explicitamente títulos com `coupon.storeId` nulo e informa que compra direta deve ser resgatada pela área autenticada do titular; porém, a rota autenticada indicada pela mensagem ainda não está presente na árvore de APIs do Jogador.
- O serviço `startCouponPixPayout` continua exigindo `storeId` no input e compara o valor com `coupon.storeId`. A rota pública só o chama depois de confirmar que o título tem loja.
- No webhook Asaas, a atualização do título vencedor usa também a condição `storeId: payout.storeId`, e a criação/atualização do recibo copia `payout.storeId`. Esses pontos precisam ser adaptados de forma coordenada caso o payout possa ter origem PLAYER sem loja; não basta alterar a rota pública ou tornar o input opcional.

**Correção de escopo para a implementação:**
1. Não criar uma segunda relação de titularidade redundante em `Coupon` sem necessidade: avaliar e consolidar o vínculo existente `Coupon.purchaseId` → `Purchase.playerId`, tornando-o obrigatório para títulos emitidos a partir de compras APE e preservando as regras de emissão que ainda precisem de compatibilidade.
2. Manter `Coupon.storeId` nulo para compras diretas do Jogador e manter loja real para títulos vendidos pelo Vendedor. A relação `Coupon.purchaseId` → `Purchase.playerId` identifica a origem da compra e sustenta o histórico privado do comprador, mas não é critério de titularidade para resgate de título físico ao portador. O fluxo de prêmio do jogador cadastrado deve creditar a carteira digital conforme a regra específica registrada na seção 10.32.
3. Tornar `CouponPayout.storeId` e `CouponPayoutReceipt.storeId` opcionais somente após mapear e adaptar todos os consumidores, incluindo webhook, retry administrativo, recibo, relatórios e índices. A ausência de loja nunca poderá funcionar como autorização.
4. No webhook, atualizar o cupom por `id` e pela origem/estado esperados, validando que o payout corresponde ao título; não exigir igualdade com uma loja inexistente para um payout PLAYER. Preservar a verificação canônica da transferência Asaas, valor, referência externa, destino Pix, idempotência e transição única de estado.
5. Manter o fluxo público para títulos de Vendedor e adicionar endpoint autenticado separado para o Jogador. O endpoint deve validar titularidade, status `WINNER`, prazo de sete dias, valor de prêmio e inexistência de payout ativo antes de iniciar a transferência.
6. A emissão e a confirmação de pagamento continuam sendo uma lacuna separada: o serviço de emissão e a ramificação `PIX_PREMIO` de `confirmPixPayment` precisam ser auditados/alterados para reconhecer compra PLAYER sem `cashierId`, sem gerar comissão de Vendedor e sem criar loja fictícia.
7. Não liberar a compra/resgate Pix Prêmio na Área do Jogador até que emissão, confirmação, titularidade, resgate, webhook, recibo, testes de rota e PostgreSQL estejam implementados e validados pela CI.

**Estado desta verificação:** foram confirmadas as nulabilidades reais de `Coupon.storeId` e `Coupon.purchaseId`, e as dependências ainda obrigatórias de loja em payout/recibo. A árvore de APIs do Jogador não contém endpoint autenticado de resgate. Nenhum schema, serviço de produção, webhook ou rota foi alterado nesta etapa. Nenhum pagamento, transferência, merge, deploy ou APK foi executado.


### 10.31 — Correção da regra de titularidade do Pix Prêmio: título ao portador (01/01/2027)

**Correção normativa:** o título Pix Prêmio é **ao portador**. A legitimidade operacional para solicitar o resgate decorre da apresentação/posse do título válido, e não da identidade da conta que realizou a compra. Portanto, `Purchase.playerId` não pode ser usado como requisito geral para autorizar o resgate, nem se deve exigir que o usuário autenticado que comprou seja a mesma pessoa que apresenta o título premiado.

**Regras para implementação do resgate:**
- O QR Code/código público único do título identifica o título e permite iniciar a consulta/resgate, sem expor dados pessoais ou financeiros desnecessários.
- O servidor deve validar que o código corresponde a título emitido pela APE, que o título está efetivamente no estado premiado elegível, que o prazo de até sete dias não expirou e que não existe resgate/transferência incompatível já iniciado ou concluído.
- O portador informa a chave Pix de destino no fluxo de resgate. A chave deve ser validada e vinculada à solicitação persistida antes de iniciar a transferência Asaas.
- A reserva do resgate, a criação da tentativa de transferência, a idempotência, a proteção contra concorrência e a prevenção de pagamento duplicado permanecem obrigatórias. O título só pode ser marcado como pago após confirmação canônica da transferência pelo Asaas.
- Não exigir sessão PLAYER nem igualdade `coupon.purchase.playerId === sessionUser.id` como prova de titularidade do prêmio. A compra continua ligada à `Purchase` para rastreabilidade contábil, auditoria, confirmação de pagamento e prevenção de emissão duplicada, mas esse vínculo não restringe quem pode apresentar o título ao portador.
- A ausência de `storeId` em título de compra direta não pode impedir o resgate nem ser interpretada como autorização automática. A elegibilidade deriva do título e de seu estado; a loja permanece uma dimensão de origem/venda, não uma condição de titularidade do prêmio.
- O fluxo QR Code deve ser coerente para títulos ao portador vendidos por Vendedor ou adquiridos diretamente pelo Jogador. A rota autenticada do Jogador pode continuar sendo usada para histórico e consulta privada, mas não deve ser a única via de resgate nem impor vínculo de conta ao portador.

**Correção das recomendações anteriores:** onde as seções 10.28, 10.29 e 10.30 mencionam autorização de resgate por `Purchase.playerId === sessionUser.id`, essa condição fica revogada para o resgate do prêmio. A associação `Coupon.purchaseId` → `Purchase.playerId` continua útil para rastrear a origem da compra e exibir o histórico privado do comprador, mas não define o portador autorizado a receber o prêmio. A necessidade de tornar `CouponPayout.storeId` e `CouponPayoutReceipt.storeId` opcionais para representar operações sem loja permanece válida e deve ser tratada junto com os consumidores e o webhook Asaas.

**Estado:** esta seção corrige a regra de titularidade do resgate. Nenhuma rota, serviço, schema ou webhook foi alterado nesta correção documental. O fluxo de resgate e a conciliação Asaas ainda precisam ser implementados/auditados segundo a regra de título ao portador. Nenhum pagamento, transferência, merge, deploy ou APK foi executado.


### 10.32 — Distinção entre prêmio do jogador cadastrado e título físico ao portador (01/01/2027)

**Correção normativa aprovada:** existem dois fluxos distintos de recebimento de prêmio. A regra de título ao portador aplica-se ao **título físico** e não deve ser generalizada para substituir o fluxo de carteira digital do Jogador cadastrado.

**A. Jogador cadastrado na plataforma — crédito automático em carteira**
- Quando o ganhador é um Jogador cadastrado e o prêmio está associado à sua participação/compra digital, o servidor deve creditar automaticamente o valor devido na carteira digital interna desse Jogador, após a apuração válida.
- O Jogador não precisa apresentar o título, abrir um resgate de prêmio nem informar uma chave Pix para receber o crédito na carteira.
- O crédito deve ser registrado em ledger financeiro próprio, rastreável ao prêmio, sorteio/rodada, produto e origem da compra, com idempotência e proteção transacional contra crédito duplicado.
- Para retirar dinheiro, o Jogador informa/usa sua chave Pix e solicita saque de qualquer valor que esteja disponível na carteira, sem exigir o resgate individual de cada prêmio. O saque é uma operação separada do crédito do prêmio e usa o fluxo comum de transferência de saída via Asaas, com reserva/débito transacional, idempotência e confirmação canônica do provedor.
- A carteira do Jogador é distinta da carteira consolidada de comissão do Vendedor/cambista. Não misturar saldos, ledgers, regras de disponibilidade ou permissões.

**B. Título físico — ao portador**
- O título físico premiado é ao portador. A pessoa que legitimamente apresentar o título físico válido pode solicitar o pagamento, ainda que não seja a pessoa/conta que realizou a compra.
- O portador informa a chave Pix de destino no fluxo de resgate. Não exigir autenticação da conta compradora nem igualdade com `Purchase.playerId` como condição para reconhecer o portador.
- O servidor valida o código/QR Code único, emissão legítima, resultado e estado premiado, prazo aplicável de até sete dias, valor devido e inexistência de outro resgate/transferência ativo ou concluído.
- O pagamento do título físico é uma transferência de prêmio via Asaas, reservada e registrada com idempotência; só pode ser marcado como pago após confirmação canônica da transferência.
- O vínculo da venda física com a compra, Vendedor/cambista e loja, quando aplicável, permanece para auditoria e rastreabilidade, mas não transforma o comprador registrado em titular exclusivo do título ao portador.

**Regras comuns e separação obrigatória**
- Apuração e cálculo do prêmio continuam obedecendo às regras próprias do Pix Prêmio e da Super Sena.
- O crédito em carteira do Jogador e o pagamento do título físico ao portador são destinos distintos: não creditar automaticamente na carteira do comprador um prêmio devido ao portador de título físico, nem exigir que o Jogador cadastrado faça resgate público de um prêmio que deve ser creditado em sua carteira.
- Os dois caminhos devem usar serviços financeiros compartilhados quando apropriado, mas manter operações de domínio explícitas e diferentes: crédito de prêmio em carteira; saque de carteira; e payout de título físico ao portador.
- O saque de carteira não é o mesmo evento que o resgate de um título físico. A chave Pix é necessária para o saque/transferência, não para o crédito interno do prêmio.
- A implementação deve identificar de forma confiável a modalidade/origem do título (digital do Jogador ou físico ao portador); não inferir o destino do prêmio apenas de `Purchase.playerId` ou da presença/ausência de `storeId`.

**Impacto na auditoria e no plano de trabalho**
1. Reavaliar os fluxos atuais de apuração e liquidação para identificar se os prêmios do Jogador cadastrado são creditados em carteira ou se permanecem apenas como obrigação pendente.
2. Auditar o modelo/ledger da carteira do Jogador, separando-o da carteira do Vendedor, e verificar crédito automático, saldo disponível, saque de qualquer valor, reserva, idempotência, concorrência e webhook Asaas.
3. Manter o resgate por QR Code/chave Pix para títulos físicos ao portador, sem impor titularidade pela conta compradora.
4. Modelar e persistir a modalidade/origem do título de forma explícita, se ainda não houver representação suficiente, para que o servidor escolha o destino correto do prêmio sem heurística ambígua.
5. Atualizar testes unitários, de rota e PostgreSQL para cobrir ambos os fluxos e provar que não há crédito e payout duplicados nem mistura entre carteira do Jogador e carteira do Vendedor.

**Estado:** regra documental corrigida. Esta atualização não declara que o crédito automático na carteira do Jogador ou o saque integralmente validado já estejam implementados. Nenhuma rota, serviço, schema ou webhook de produção foi alterado nesta correção documental. Nenhum pagamento, transferência, merge, deploy ou APK foi executado.


### 10.33 — Auditoria inicial do crédito em carteira e saque do Jogador (01/01/2027)

A leitura do schema e dos serviços de liquidação na branch confirma que a distinção normativa da seção 10.32 ainda não está integralmente implementada:

- User possui relação genérica com LedgerEntry e Withdrawal; isso permite registrar lançamentos e saques, mas não comprova por si só a existência de carteira do Jogador pronta e operacional.
- LedgerEntry possui userId, purchaseId, participationId, withdrawalId, productCode, availableAt, tipo, valor e chave de idempotência única. É uma base potencial para o ledger, mas a auditoria precisa confirmar os tipos de lançamento, invariantes de saldo, reserva e regras de disponibilidade antes de utilizá-lo para prêmios.
- Withdrawal possui proprietário, valor, chave Pix, referência de transferência, estado e histórico. A presença do modelo não comprova que o Jogador tenha uma API e uma experiência completas para informar chave Pix e sacar qualquer saldo disponível.
- A árvore src/modules/wallet contém somente withdrawal-concurrency.postgres.integration.test.ts; não foi encontrado ali um serviço de domínio de carteira/crédito/saque do Jogador.
- src/modules/rounds/settle-numeric-round-prizes.ts calcula e persiste a obrigação em NumericParticipationLine.prizeCents. O comentário e o fluxo dizem explicitamente que a apuração não credita carteira nem marca o prêmio como pago; todos os ganhadores seguem atualmente para um processo de resgate Pix separado.
- A árvore src/app/api/player contém rotas de compra, inclusive pix-premio/purchases, mas não foi localizada uma rota de carteira/saque do Jogador na árvore verificada.

**Conclusão desta auditoria:** não declarar como implementado o crédito automático de prêmio na carteira do Jogador nem o saque de qualquer saldo disponível. O modelo genérico de ledger e o modelo de saque são estruturas existentes, mas o serviço de crédito de prêmio, a carteira do Jogador, a consulta de saldo, a configuração/gestão de chave Pix e o saque completo precisam ser localizados ou implementados e testados. O fluxo de título físico ao portador continua sendo um caso separado e não deve ser alterado para simular a carteira do Jogador.

**Próxima sequência técnica:**
1. Auditar todos os usos de LedgerEntry e Withdrawal, incluindo enum de tipos, serviços, rotas e webhooks, para identificar se já existe saldo derivado confiável e quais operações são exclusivas do Vendedor.
2. Definir ledger do Jogador com crédito automático idempotente após apuração, disponibilidade e saldo calculados no servidor; nunca aceitar saldo enviado pelo cliente.
3. Criar/confirmar endpoints autenticados para saldo, chave Pix e saque, com limite inferior igual ao saldo disponível, reserva transacional, concorrência, idempotência e transferência Asaas confirmada canonicamente.
4. Adaptar a liquidação de cada produto para creditar carteira somente quando o ganhador for Jogador cadastrado com prêmio de participação digital; manter o payout externo para título físico ao portador.
5. Cobrir ambos os fluxos com testes unitários, de rota e PostgreSQL antes de habilitar a experiência ao Jogador.

**Estado:** auditoria inicial registrada; nenhum serviço, rota, schema ou webhook de produção foi alterado. Nenhuma transferência, merge, deploy ou APK foi executado.


### 10.34 — Auditoria dos usos de ledger e saque: separação Cambista/Jogador (01/01/2027)

**Achados confirmados no código da branch:**

1. O enum LedgerEntryType já prevê DEPOSIT, PURCHASE_DEBIT, PRIZE_CREDIT, WITHDRAWAL_RESERVE, WITHDRAWAL_RELEASE, WITHDRAWAL_PAID, REFUND, ADJUSTMENT e CASHIER_COMMISSION_CREDIT. Portanto, o schema comporta conceitualmente créditos de prêmio, mas a existência do enum PRIZE_CREDIT não comprova que a apuração efetue esse lançamento.
2. A rota GET/POST /api/cashier/wallet é explicitamente exclusiva para role CASHIER. A leitura agrega lançamentos de ledger por userId e disponibilidade; o POST bloqueia a linha do User, calcula o saldo disponível, cria Withdrawal pelo valor integral disponível e lança WITHDRAWAL_RESERVE negativo em transação serializável. A chave Pix é recebida nessa solicitação.
3. A interface CashierWallet consome somente /api/cashier/wallet e apresenta comissões por produto e a ação “Sacar todo o saldo disponível”. Essa carteira é a carteira consolidada de comissão do Cambista; não é a carteira de prêmios do Jogador.
4. O teste src/modules/wallet/withdrawal-concurrency.postgres.integration.test.ts cria usuários PLAYER e simula reserva concorrente de saldo e encerramento de saque. Isso comprova cobertura de invariantes de concorrência em teste, mas não cria uma rota, serviço ou interface de carteira para o Jogador.
5. O serviço src/modules/rounds/settle-numeric-round-prizes.ts continua apenas calculando e persistindo NumericParticipationLine.prizeCents. Seu comentário e implementação deixam explícito que não credita carteira; os prêmios seguem para fluxo separado de payout Pix.
6. Na árvore de APIs verificada não há /api/player/wallet nem rota equivalente de saque do Jogador. A única rota de carteira identificada é /api/cashier/wallet.
7. O fluxo de saque do Cambista e a infraestrutura genérica de Withdrawal não devem ser simplesmente liberados para PLAYER: faltam serviço e API de carteira do Jogador, política de chave Pix persistida, leitura de saldo específica e integração comprovada entre PRIZE_CREDIT, reserva e transferência Asaas.

**Risco de implementação identificado:** reaproveitar cegamente a rota de Cambista exporia ao Jogador uma carteira que hoje é alimentada e apresentada como comissão consolidada, misturando origens e regras. Reaproveitar somente componentes de baixo nível (reserva transacional, idempotência, modelo de transferência e reconciliação Asaas) exige um serviço de domínio com autorização e contabilização explícitas para PLAYER.

**Decisão técnica para a próxima alteração:** antes de escrever código, mapear todos os pontos de criação/consumo de LedgerEntry e Withdrawal e a confirmação do webhook Asaas. Definir uma carteira lógica por usuário com saldos segregados por finalidade ou, preferencialmente, um ledger comum com classificação de origem/finalidade obrigatória e consultas de saldo que nunca misturem comissão de CASHIER com prêmio de PLAYER. O crédito PRIZE_CREDIT deve ser idempotente e ligado à obrigação premiada; o saque do Jogador deve reservar apenas saldo elegível do próprio Jogador, aceitar qualquer valor positivo até o disponível, e confirmar a saída somente após confirmação canônica Asaas. Não presumir que a chave Pix informada no saque do Cambista seja uma chave já cadastrada ou reutilizável pelo Jogador.

**Estado:** auditoria de rota, interface, enum e teste concluída nesta etapa. Nenhuma alteração de schema, rota, serviço, webhook ou interface de produção foi feita. Nenhum pagamento, transferência, merge, deploy ou APK foi executado.


### 10.35 — Lacuna crítica na autorização e conciliação Asaas de saques (01/01/2027)

A inspeção de src/app/api/payments/asaas/transfers/authorize/route.ts e src/app/api/payments/asaas/transfers/webhook/route.ts encontrou uma lacuna que deve ser resolvida antes de considerar qualquer saque de carteira operacional:

- A autorização prévia de transferências Asaas procura o ID somente em CouponPayoutTransferAttempt e PrizePaymentBatch. Não consulta Withdrawal. Uma transferência de saque criada a partir de Withdrawal não é reconhecida por essa autorização e tende a ser recusada como operação não localizada.
- O webhook de transferências Asaas também processa somente CouponPayoutTransferAttempt e PrizePaymentBatch/PrizePaymentRequest. Não localiza nem atualiza Withdrawal, não registra WITHDRAWAL_PAID após confirmação canônica e não lança WITHDRAWAL_RELEASE em caso de falha/cancelamento.
- O modelo Withdrawal contém providerTransferId e campos de estado do provedor, mas esses campos não bastam sem uma ramificação de autorização e conciliação ligada ao registro de saque.
- O endpoint de autorização valida estado, valor e destino Pix para os dois tipos atualmente suportados; a futura ramificação Withdrawal precisa manter validação equivalente, incluindo ID de transferência, external reference, valor, destino Pix criptografado, proprietário, estado e vínculo com a reserva contábil.
- O webhook já consulta o estado canônico da transferência no Asaas e trata notificações como sinal de atualização; a ramificação Withdrawal deve reutilizar esse padrão, com idempotência de evento e transição única de estado.

**Implicação:** não se deve habilitar saque de Jogador nem declarar o saque de Cambista plenamente reconciliado com Asaas até existir tratamento explícito de Withdrawal nos dois endpoints. A auditoria também deve confirmar o caminho atual de saque do Cambista, pois a rota POST apenas cria Withdrawal e reserva saldo; o código inspecionado não demonstra que essa solicitação seja automaticamente enviada ao Asaas.

**Plano de correção:** desenhar uma máquina de estados única de Withdrawal com autorização Asaas e webhook canônico, mas validar papel e finalidade do saldo na criação da solicitação. Em caso DONE, marcar PAID uma única vez e registrar WITHDRAWAL_PAID; em FAILED/CANCELLED, liberar a reserva uma única vez por WITHDRAWAL_RELEASE e registrar histórico/auditoria. Transferência sem vínculo, valor ou destino divergente deve ser recusada. A operação deve ser idempotente e protegida contra concorrência e eventos fora de ordem.

**Estado:** achado de auditoria registrado. Nenhuma alteração em endpoint, serviço, schema, webhook ou interface foi feita nesta etapa; nenhuma transferência real foi iniciada.

## 10.36. Auditoria complementar — carteiras, saques automáticos e insuficiência de saldo (01/01/2027)

### Requisitos funcionais consolidados

- A nomenclatura funcional atual é **Vendedor**, não Cambista. A carteira do Vendedor é única na plataforma e recebe comissões de todos os produtos atuais e futuros.
- A chave Pix do Vendedor é cadastrada pelo Administrador Geral no cadastro do Vendedor e vinculada ao seu perfil/carteira. O Vendedor aciona **Sacar** sem informar novamente a chave.
- A carteira do Jogador é separada da carteira do Vendedor. Prêmios de participações digitais são creditados automaticamente após apuração válida. O Jogador aciona **Sacar**, informa sua chave Pix e a transferência é realizada pelo Asaas.
- Os dois saques são automáticos e não exigem aprovação administrativa. A intervenção humana é excepcional, para falhas que não possam ser resolvidas por reconciliação automática.
- Se o Asaas recusar definitivamente uma transferência por insuficiência de saldo da conta da plataforma, o sistema deve encerrar a tentativa, liberar a reserva e devolver o valor ao saldo disponível do titular, notificar o usuário e impor bloqueio individual de novas tentativas por uma hora. O bloqueio deve ser validado no backend e expirar automaticamente. Se o estado da transferência for ambíguo, manter a reserva e reconciliar antes de permitir nova tentativa.
- O Zabbix Hook deve receber/interpretar o evento de insuficiência de saldo e alertar a operação. O Zabbix não substitui a decisão transacional da APE nem a consulta canônica ao Asaas.

### Estado encontrado no código da branch

- A rota existente `src/app/api/cashier/wallet/route.ts` é exclusiva de `role === CASHIER`; exige que a chave Pix seja enviada no corpo da requisição, reserva todo o saldo disponível e cria `Withdrawal` em `PENDING`. Não executa a transferência Asaas. O texto de auditoria ainda usa “cambista”.
- Não há rota de carteira/saque do Jogador em `src/app/api/player`; a árvore contém somente rotas de compras.
- O endpoint `src/app/api/payments/asaas/transfers/authorize/route.ts` autoriza transferências vinculadas a `CouponPayoutTransferAttempt` ou `PrizePaymentBatch`. Não consulta `Withdrawal`.
- O webhook `src/app/api/payments/asaas/transfers/webhook/route.ts` reconcilia `CouponPayoutTransferAttempt` e `PrizePaymentBatch/PrizePaymentRequest`, mas não localiza nem atualiza `Withdrawal`; também não lança `WITHDRAWAL_PAID` nem `WITHDRAWAL_RELEASE`.
- O reconciliador `src/app/api/internal/asaas/transfers/reconcile/route.ts` percorre tentativas de `CouponPayoutTransferAttempt` e lotes `PrizePaymentBatch`; não inclui `Withdrawal`.
- A integração `src/modules/payments/asaas.ts` fornece criação/consulta/listagem de transferências, mas não foi encontrado um serviço de domínio que conecte o ciclo de vida de `Withdrawal` à criação, autorização e reconciliação de transferência Asaas.
- O schema possui `Withdrawal`, campos de transferência do provedor e tipos de ledger `WITHDRAWAL_RESERVE`, `WITHDRAWAL_RELEASE` e `WITHDRAWAL_PAID`, mas a existência desses campos/enums não comprova um fluxo funcional.
- A migration `20261117020000_asaas_wallet_withdrawals` adicionou os campos legados `asaasTransferId`, `asaasTransferStatus` e `asaasTransferFailureReason`. O schema atual usa `providerTransferId`, `providerTransferStatus` e `providerTransferFailureReason`; não foi identificada nessa migration a renomeação correspondente. A cadeia completa de migrations precisa ser reconciliada antes de alterar o schema.
- Não foram encontrados caminhos de código, rotas ou arquivos de configuração com integração Zabbix na árvore da branch. O requisito Zabbix Hook ainda não está implementado/identificado.

### Conclusão e próximos passos técnicos

O saque de carteira ainda não está completo para o Vendedor e não existe para o Jogador. Não é seguro apenas acrescentar um webhook: primeiro é necessário unificar o modelo e o serviço de saque para ambos os papéis, modelar a chave Pix pré-cadastrada do Vendedor, manter a chave informada pelo Jogador protegida, implementar a criação idempotente da transferência Asaas, incluir `Withdrawal` na autorização, webhook e reconciliação, e cobrir os estados pagos, falha definitiva e resultado ambíguo.

A falha por insuficiência de saldo da plataforma deve ser classificada a partir do código/mensagem canônica do Asaas, sem confundir com saldo insuficiente na carteira do usuário. O tratamento deve liberar a reserva uma única vez, registrar o motivo, gerar notificação ao titular e aplicar bloqueio individual com expiração de uma hora. O alerta Zabbix deve ser disparado por evento confiável e idempotente; a disponibilidade do Zabbix não pode ser condição para devolver o saldo ou manter a integridade financeira.

Nenhuma implementação de saque, alteração de schema ou integração Zabbix foi feita nesta etapa de auditoria. A geração/empacotamento do APK, merge e deploy permanecem suspensos.



## 10.37. Implementação inicial — crédito digital e ciclo de saque Asaas (01/01/2027)

### Alterações gravadas na branch

- `src/modules/rounds/settle-numeric-round-prizes.ts`: prêmios de participações digitais com `Purchase.playerId` são lançados automaticamente como `PRIZE_CREDIT` na carteira do Jogador. A chave de idempotência é específica por linha premiada (`numeric-player-prize-credit:<lineId>`); o crédito também marca `prizeCreditedAt`. Participações emitidas pelo Vendedor/Cambista, sem `playerId`, não são creditadas nessa carteira e permanecem no fluxo de título físico.
- `src/modules/rounds/round-lifecycle.postgres.integration.test.ts`: o teste de apuração simultânea foi atualizado para exigir um único crédito de carteira para o Jogador e conferir o valor e `prizeCreditedAt`.
- `src/app/api/player/wallet/route.ts`: criada consulta autenticada de saldo, lançamentos e saques do Jogador; a rota PATCH registra a chave Pix do próprio Jogador de forma criptografada.
- `prisma/schema.prisma` e migration `20270101030000_user_wallet_pix_key`: adicionados campos criptografados e mascarados para chave Pix de usuário e campo `withdrawalBlockedUntil`.
- `src/app/api/admin/cashiers/[cashierId]/pix-key/route.ts`: criada rota administrativa para cadastrar a chave Pix do Vendedor/Cambista sem expor o valor em texto puro.
- `src/modules/wallet/request-withdrawal.ts`: criado serviço comum de reserva e solicitação de saque para `PLAYER` e `CASHIER`. O saldo é reservado antes da chamada externa; o saque usa referência externa própria, chave Pix criptografada e transferência Asaas. Resposta ambígua mantém reserva para reconciliação.
- `src/app/api/cashier/wallet/route.ts`: POST passou a usar o serviço compartilhado e não recebe mais a chave Pix no pedido de saque.
- `src/app/api/payments/asaas/transfers/authorize/route.ts`, `webhook/route.ts` e `src/app/api/internal/asaas/transfers/reconcile/route.ts`: `Withdrawal` passou a ser reconhecido na autorização, na confirmação canônica e na reconciliação. DONE marca PAID; FAILED/CANCELLED devolve a reserva por lançamento idempotente.
- Recusa do Asaas explicitamente identificada como saldo insuficiente da conta da plataforma encerra a tentativa, devolve a reserva e aplica bloqueio individual de uma hora. Erros ambíguos não liberam o saldo.

### Limitações ainda abertas — não declarar concluído

- O mapeamento da insuficiência de saldo usa códigos/mensagens explícitos retornados pela API. É necessário validar os códigos efetivamente emitidos pela conta/ambiente Asaas antes de considerar esse classificador completo.
- A integração Zabbix Hook e notificações entregues ao Jogador/Vendedor ainda não foram implementadas. Os eventos atuais ficam registrados em auditoria; isso não equivale a notificação operacional.
- A interface do Jogador para carteira, cadastro de chave Pix e saque ainda precisa ser integrada à nova API. A API está disponível, mas não se deve afirmar que a experiência visual está pronta.
- A interface do Vendedor ainda deve ser verificada no fluxo real com chave pré-cadastrada e mensagens de bloqueio.
- Os testes de integração PostgreSQL e a suíte completa precisam executar após a geração do Prisma Client com o novo schema. Não há resultado de CI aprovado para o conjunto final de commits desta etapa.

O APK continua sem empacotamento, merge ou deploy.


## 10.38. Notificações, Zabbix e interface do saque (01/01/2027)

- Foi criado o modelo persistente `UserNotification` com chave de idempotência e a API autenticada `/api/account/notifications` para listar notificações e marcá-las como lidas.
- O webhook canônico do Asaas grava notificação para o titular quando o saque termina em PAID ou FAILED/CANCELLED. A falha definitiva de saldo da plataforma também gera notificação e devolve o valor na mesma transação.
- Foi criado `src/modules/wallet/zabbix-alert.ts`. A recusa por saldo insuficiente envia evento JSON para `ZABBIX_WEBHOOK_URL` (token opcional em `ZABBIX_WEBHOOK_TOKEN`). A chamada é best-effort e não condiciona a reserva, devolução ou bloqueio financeiro.
- `.env.example` documenta o hook. A chave `STORE_PIX_KEY_ENCRYPTION_KEY` protege agora as chaves Pix de lojas e usuários.
- A interface `CashierWallet` deixou de solicitar a chave a cada saque e passou a usar a chave cadastrada pelo Administrador Geral, exibindo somente a versão mascarada. A API de carteira do Jogador expõe a própria chave mascarada e permite seu cadastro/atualização.

**Pendências restantes:** integrar uma interface visual de carteira/saque e notificações na área do Jogador; verificar a interface do Vendedor com os novos estados; validar os códigos reais de saldo insuficiente emitidos pelo Asaas; adicionar testes automatizados específicos do serviço compartilhado, webhook Withdrawal, reconciliação, lockout e entrega de alertas. A integração Zabbix depende de configurar um endpoint compatível no ambiente. Nenhum teste é considerado aprovado até o CI concluir.


## 10.39. Crédito automático Pix Prêmio e interfaces de carteira (01/01/2027)

- O fechamento do grupo Pix Prêmio agora verifica o `purchaseId` de cada título vencedor. Se a compra pertence a um Jogador (`Purchase.playerId`), cria `PRIZE_CREDIT` idempotente, registra notificação e marca o título como `REDEEMED` no mesmo commit transacional. Assim o crédito digital não aguarda QR Code ou chave Pix para recebimento.
- Títulos emitidos por Vendedor/Cambista sem `playerId` permanecem `WINNER` e seguem no fluxo de resgate do título físico ao portador. O saldo do Vendedor não recebe o prêmio do portador.
- A interface `PlayerWallet` foi criada e integrada ao painel do Jogador: consulta saldo, cadastro de chave Pix, saque, histórico e notificações.
- A carteira do Vendedor também passou a apresentar notificações da conta. A chave Pix de saque continua mascarada na interface e cadastrada pelo Administrador Geral.

A validação automática completa permanece pendente do CI final. O fluxo de prêmio físico ao portador não foi alterado por essas rotinas de crédito digital.

## 10.40. Registro consolidado das decisões financeiras e de carteira (01/01/2027)

Esta seção é a referência mais recente para decisões de produto e implementação dos fluxos de carteira, crédito e saque. As seções 10.34–10.36 preservam o retrato histórico da auditoria anterior e não descrevem mais o HEAD atual. Onde houver divergência, esta seção e a seção 14 de docs/INTEGRACAO_PRODUTOS_APE.md prevalecem.

### Decisões funcionais aprovadas

1. **Plataforma e produtos:** uma única aplicação APE no servidor para Pix Prêmio e Super Sena. Só emissão/numeração, modalidade de sorteio, apuração e cálculo/distribuição do prêmio são específicos de cada produto. Pagamento, carteira, saque, transferência, notificações, administração, auditoria e reconciliação são serviços comuns.
2. **Provedores:** Mercado Pago para entrada de pagamentos de títulos; Asaas para todas as saídas Pix, incluindo resgate de títulos físicos e saques de Jogador e Vendedor. Adaptadores devem permitir futura substituição por um único provedor. Não alterar credenciais nem ativar produção sem autorização.
3. **Prêmio digital:** prêmio de participação vinculada a Purchase.playerId é creditado automaticamente na carteira do Jogador após apuração válida. Crédito e notificação usam idempotência por prêmio. Não exigir QR Code, chave Pix ou ação de resgate para creditar a carteira.
4. **Título físico:** título impresso é ao portador. Resgate pertence ao portador legítimo, não necessariamente ao comprador nem a usuário cadastrado. O título físico não é creditado na carteira do comprador ou do Vendedor. Validar título/QR, estado, prazo de sete dias, destino Pix e estado canônico Asaas; impedir dupla liquidação. A modalidade de origem deve ser explícita no domínio e não inferida exclusivamente de playerId/storeId.
5. **Carteiras:** carteira do Jogador e carteira do Vendedor são distintas. A carteira do Jogador recebe prêmios digitais; a do Vendedor recebe comissão consolidada dos produtos. productCode identifica origem para relatório/auditoria, não carteiras separadas. Nunca misturar os saldos ou permissões.
6. **Chaves Pix:** Administrador Geral cadastra chave do Vendedor; o Vendedor não a informa no saque. Jogador cadastra/atualiza sua própria chave autenticado. Ambas ficam criptografadas em repouso e somente a versão mascarada é exibida em interfaces/auditoria.
7. **Saques:** automáticos via Asaas, sem aprovação administrativa ordinária. Reserva serializável/idempotente antes da chamada externa; reconciliação canônica antes de concluir. DONE registra PAID e WITHDRAWAL_PAID sem segundo débito; falha/cancelamento definitivo devolve reserva por WITHDRAWAL_RELEASE único. Timeout/estado desconhecido mantém reserva.
8. **Valor do saque:** o saque é sempre total para Jogador e Vendedor. A solicitação reserva e transfere todo o saldo disponível/sacável no instante da reserva; não existe saque parcial nem escolha de valor pelo usuário. A implementação atual que reserva todo o saldo está alinhada com a regra. Os testes de concorrência, idempotência e reconciliação continuam necessários.
9. **Insuficiência da plataforma:** apenas recusa definitiva Asaas por saldo insuficiente da conta da plataforma devolve a reserva, notifica titular e aplica bloqueio individual de uma hora. Não confundir com saldo insuficiente do usuário. Erro ambíguo não libera reserva nem ativa bloqueio.
10. **Notificações e Zabbix:** notificar Jogador/Vendedor sobre crédito e estados terminais do saque. O Zabbix recebe alerta best-effort de insuficiência de saldo por hook configurado; não decide estados financeiros e não pode bloquear a devolução.
11. **Prazo:** resgate de título físico permanece limitado a sete dias; o crédito interno de prêmio digital é automático após apuração e não depende desse resgate.
12. **Proteção e trilha:** ledger é a fonte do saldo; reservas e liberações são lançamentos compensatórios rastreáveis. Chaves Pix nunca aparecem em texto puro em logs/notificações. Eventos e transições são auditáveis.

### Estado implementado no HEAD — não confundir com aceite integral

- Crédito automático digital Super Sena e Pix Prêmio; separação do título físico por caminho de origem já presente no código.
- API e interface da carteira do Jogador; cadastro criptografado de chave Pix.
- Serviço compartilhado de saque PLAYER/CASHIER, integração de Withdrawal à autorização/webhook/reconciliação Asaas, reserva, confirmação e devolução idempotentes.
- Cadastro administrativo de chave Pix do Vendedor por rota dedicada; interface de carteira do Vendedor usa chave mascarada.
- Modelo/API de notificações e exibição nas interfaces; hook Zabbix best-effort configurável.

### Lacunas e riscos ainda abertos

- A regra de saque total está definida para Jogador e Vendedor; confirmar por testes que API e interface não aceitam valor parcial e que o total reservado corresponde ao saldo disponível calculado no servidor.
- A rota administrativa dedicada para chave Pix do Vendedor existe, mas a integração com o formulário/fluxo de cadastro e edição do Vendedor ainda precisa ser ligada e testada ponta a ponta.
- Validar o contrato real da autorização Asaas, códigos canônicos de saldo insuficiente e destino Pix retornado no sandbox; não considerar heurística de mensagem como validação completa.
- A classificação digital/físico precisa de campo de origem explícito e invariantes de banco, sem inferência frágil a partir de playerId/storeId.
- Adicionar testes focados para serviço compartilhado, saque total, corrida entre saque/crédito, webhook duplicado e fora de ordem, reconciliação de criação ambígua, liberação única, lockout e Zabbix indisponível.
- Confirmar migrations numa base PostgreSQL limpa e compatibilidade do schema com a cadeia completa de migrations.
- CI mais recente observado: execução #576 para commit 37c1400d6bec5c623e6d340ce608c2d774d3eb82, ainda em andamento na última consulta. Execuções #568 e #575 foram canceladas. Nenhum resultado verde deve ser presumido.
- O APK permanece sem empacotamento; não houve merge nem deploy.

### Regra de manutenção documental

Decisões aprovadas devem ser registradas na mesma alteração em docs/INTEGRACAO_PRODUTOS_APE.md e resumidas em docs/BRANCH-STATUS.md. Requisitos de segurança correspondentes também devem constar em docs/SECURITY_ARCHITECTURE.md. Documentos em docs/originais/ são fonte preservada e não devem ser sobrescritos. Cada decisão deve indicar claramente se é aprovada, implementada, parcialmente implementada, validada por testes ou ainda pendente.


## 10.41. Cadastro de Vendedores pelo Administrador Geral (01/01/2027)

### Implementação registrada na branch

- Criada a API `src/app/api/admin/cashiers/route.ts`: GET lista contas CASHIER com chave somente mascarada; POST cria conta CASHIER com nome, usuário, senha inicial, WhatsApp e chave Pix.
- A senha é armazenada por `hashPassword`; a conta inicia com `mustChangePassword=true`.
- A chave Pix é validada por tipo e armazenada criptografada via `encryptStorePixKey`; somente máscara e tipo são retornados e registrados em auditoria.
- Criado `src/components/admin/admin-cashier-manager.tsx` e integrado ao painel `src/app/admin/page.tsx`, com cadastro, listagem e edição da chave Pix.
- A edição utiliza a rota dedicada `src/app/api/admin/cashiers/[cashierId]/pix-key/route.ts`, protegida por sessão ADMIN e com auditoria.
- A conta CASHIER é criada diretamente no papel operacional de Vendedor, mas deve ser vinculada a uma loja ativa já provisionada; a conta não depende de credencial STORE_ADMIN própria.

### Validação e pendências

- Foi criado `src/app/api/admin/cashiers/route.test.ts`, cobrindo listagem administrativa, autenticação/permissão, bloqueio de origem cruzada, chave Pix inválida, criação com senha hash e chave criptografada, auditoria, resposta mascarada e username duplicado.
- Os testes foram adicionados, mas ainda não foram executados; não há resultado confirmado de TypeScript, lint ou CI para este conjunto.
- Permanecem pendentes testes específicos de atualização da chave Pix e validação ponta a ponta de troca obrigatória da senha inicial e saque com a chave cadastrada pelo ADMIN.
- Não fazer merge, deploy ou empacotar APK.


## 10.42. Testes da API de provisionamento de Vendedores (01/01/2027)

- Commit `aa143edeb53cbac6709b21a8f970c197fc9b8278` adiciona `src/app/api/admin/cashiers/route.test.ts`.
- A suíte cobre GET administrativo, sessão ausente, papel não autorizado, origem inválida no POST, chave Pix incompatível com o tipo, criação transacional, hash de senha, criptografia da chave, evento `CASHIER_CREATED`, resposta sem chave em claro e conflito de username duplicado. O teste PATCH específico da chave Pix é registrado na seção 10.43.
- O arquivo é uma cobertura automatizada proposta; **não foi executado nesta etapa**. A cobertura agora também exige loja ativa no cadastro e verifica a rejeição de loja bloqueada. Não afirmar aprovação de testes, TypeScript, lint ou CI.
- A consulta de GitHub Actions para este commit não retornou workflow runs e o status combinado não contém checks. Portanto, o estado de CI é **sem execução/status reportado**, não aprovado.
- Próxima validação: executar a suíte Vitest e os checks de qualidade em ambiente de desenvolvimento; ampliar cobertura para a rota PATCH de atualização da chave Pix e para os fluxos de autenticação/troca de senha e saque.
- O APK continua sem empacotamento, merge ou deploy.


## 10.43. Testes da atualização administrativa da chave Pix do Vendedor (01/01/2027)

- Commit `d746b6aa569ed44ae83531e42e6bab45ac9ca597` adiciona `src/app/api/admin/cashiers/[cashierId]/pix-key/route.test.ts`.
- A cobertura inclui autenticação ADMIN, rejeição de sessão ausente e papel CASHIER, rejeição de chave inválida, atualização criptografada de Vendedor ativo, auditoria com chave mascarada e rejeição de conta inexistente/inativa.
- A suíte foi escrita, mas **não foi executada**. A consulta de Actions para o commit retornou zero execuções; o status combinado também retornou zero checks. Isso não representa aprovação.
- Próximo passo de validação continua sendo executar `npm test`, `npm run typecheck` e `npm run lint` num checkout preparado com dependências e Prisma Client; corrigir qualquer falha observada antes de considerar os testes aceitos.
- Não fazer merge, deploy ou empacotar APK.


## 10.44. Correção do vínculo de loja no cadastro de Vendedores (01/01/2027)

### Problema identificado na revisão de integração

A primeira versão da API criava contas `CASHIER` sem `storeId`. A autenticação compartilhada rejeita CASHIER sem loja ativa, e as rotas de emissão/fechamento operacional também usam `storeId` para delimitar o acesso. Portanto, a criação isolada poderia retornar sucesso, mas a conta não conseguiria operar.

### Correção gravada na branch

- Commit `b1ab70115eb2c4055dfa4af667bc03bf394a0cf6`: a API GET lista lojas ativas; o POST exige `storeId`, valida a loja como ACTIVE dentro da transação e grava o vínculo no usuário e na auditoria.
- Commit `6937f3e13dac3daea42d393a37e2360ee89ab3bd`: o formulário administrativo carrega lojas ativas, exige seleção e mostra a loja associada na listagem.
- Commits `154a94568e59ab906a711b136bc2e3c41d5b716a` e `d31387a303102fed9d63769a553e738da781c7fb`: os testes de criação foram adaptados para simular a loja e verificar a rejeição de loja inativa.
- A regra foi registrada em `docs/INTEGRACAO_PRODUTOS_APE.md` seção 14.9 e em `docs/SECURITY_ARCHITECTURE.md`.

### Estado e validação

- Correção de código e documentação gravada; **não executar nem considerar aprovados** TypeScript, lint ou testes até rodarem em ambiente preparado.
- O ambiente desta sessão não conseguiu clonar o repositório para executar os comandos localmente; a conexão de rede do container não resolveu o host GitHub. Não foi possível executar `npm ci`, `npm test`, `npm run typecheck` ou `npm run lint`.
- A ferramenta de consulta de Actions não retornou execuções nem checks para os commits desta etapa. Não há evidência de CI verde.
- Não remover a verificação de loja ativa dos fluxos CASHIER existentes sem uma revisão separada de todos os escopos de autorização.
- APK sem empacotamento; sem merge ou deploy.


## 10.45. Falha de TypeScript no CI #603 e correção (01/01/2027)

- A execução #603, no commit `3bc0352620d2779e22a250547bfcebb359f7c1a5`, concluiu com falha no passo **Check TypeScript**. O erro reportado foi `src/modules/wallet/request-withdrawal.ts(5,29): error TS1005: ',' expected`.
- A causa identificada foi uma declaração de import inválida: `import { decryptStorePixKey from ...`, com a chave de fechamento ausente.
- Correção aplicada no commit `d5d3be82879d0cd0e8b530349b1b53114eb82ac6`: import nomeado corrigido para `import { decryptStorePixKey } from "@/lib/wallet/store-pix-key";`.
- No momento do registro, ainda não havia execução de CI nem checks associados ao commit corretivo. A correção não é considerada validada até nova execução de TypeScript e dos passos subsequentes.
- Na execução #603, Prisma validate e Prisma generate passaram; testes, lint, migrações, testes PostgreSQL e build foram ignorados porque o typecheck falhou.
- O log de `npm ci` também reportou 16 vulnerabilidades de dependências (9 moderadas, 5 altas e 2 críticas). É necessário executar `npm audit` e avaliar correções compatíveis, sem aplicar atualização forçada ou breaking changes automaticamente.
- Não fazer merge, deploy nem empacotar APK.


## 10.46. Correção normativa: Vendedor independente, sem lojas (01/01/2027)

Esta seção substitui expressamente qualquer decisão anterior deste documento que exija loja, estabelecimento, unidade, `storeId`, perfil `STORE_ADMIN`, vínculo de Vendedor a loja ou limitação de acesso por loja. Em especial, a seção 10.44 e qualquer referência histórica que descreva a loja como requisito operacional não representam a arquitetura aprovada.

### Regra funcional aprovada

- **Não existem lojas na APE.** Não deve haver cadastro, entidade, perfil, painel, API, vínculo ou requisito de loja/estabelecimento/unidade.
- O Administrador Geral cadastra diretamente cada Vendedor. A conta CASHIER é autônoma, pertence ao usuário e não depende de entidade intermediária.
- O mesmo login do Vendedor pode ser utilizado simultaneamente em várias maquininhas, sem limite, cadastro, pareamento ou identidade individual de aparelho.
- Qualquer maquininha autenticada com aquele login pode realizar vendas normalmente e abrir o menu administrativo/financeiro do próprio Vendedor.
- Vendas, comissão, fechamentos, cobranças, carteira e permissões são vinculados ao usuário Vendedor (userId), nunca à maquininha.
- O Vendedor pode utilizar várias maquininhas e disponibilizar essas maquininhas a funcionários para operação sob seu login. Todas as operações permanecem atribuídas à conta do Vendedor autenticado.
- O menu administrativo na maquininha é a área do próprio Vendedor. Não há administrador de loja nem área administrativa de estabelecimento.

### Diretriz de implementação

- A documentação funcional é a fonte de verdade para a reformulação. Não inferir requisitos da estrutura legada nem preservar lojas por compatibilidade com código antigo.
- Remover da arquitetura nova as entidades, relações, permissões, rotas, telas, validações, migrations e dependências de loja que não correspondam às regras aprovadas.
- Reavaliar os escopos de autenticação/autorização para que sejam vinculados ao usuário Vendedor e não a `storeId`. Não remover controles de segurança: substituir a premissa de loja pela propriedade/identidade do usuário.
- O banco da plataforma nova será criado vazio. Não há dados de loja, contas ou histórico legado a preservar ou migrar.
- Documentos em `docs/originais/` permanecem intactos como arquivo histórico; não são especificação operacional vigente quando divergirem das decisões atuais.
- Esta atualização corrige a documentação normativa. A remoção de loja do código ainda precisa ser realizada e validada; não declarar implementação concluída antes da revisão de schema, migrations, APIs, autenticação, interfaces e testes.
- Não fazer merge, deploy ou empacotar APK.


## 10.47. Primeira remoção de dependências de loja no fluxo do Vendedor (01/01/2027)

- O login CASHIER em `src/app/api/auth/cashier-login/route.ts` deixou de consultar `user.store.status` e valida a conta pelo próprio estado do usuário e pelo papel CASHIER.
- A API `src/app/api/admin/cashiers/route.ts` deixou de listar lojas, exigir `storeId`, consultar Store ou gravar vínculo de loja ao criar Vendedor.
- O formulário `src/components/admin/admin-cashier-manager.tsx` deixou de solicitar loja e deixou de exibir associação de loja.
- A página `src/app/admin/page.tsx` deixou de importar/renderizar o painel “Lojas e administradores”.
- Commits desta etapa: `f2a0917` (login), `7a4c82b` (API de cadastro), `70048b3` (formulário), `f9dc823` (painel ADMIN).
- Esta é somente a primeira etapa de remoção. O schema Prisma ainda contém Store, STORE_ADMIN e relações/campos legados; também existem rotas, componentes, módulos e migrations antigas de loja. A remoção integral exige rastrear e substituir as dependências no domínio de emissão, autenticação, resgate, auditoria e persistência antes de retirar os modelos.
- **Não considerar loja removida integralmente do código** e não declarar TypeScript, lint, testes ou CI aprovados. A validação completa ainda não foi executada.
- O banco novo e vazio não exige migração de dados legados. A estratégia de migrations/schema inicial deve refletir a arquitetura limpa, sem transportar estruturas de loja.
- Não fazer merge, deploy ou empacotar APK.


## 10.48. Remoção de verificação de dados legados na migração de retirada de lojas (01/01/2027)

- A migração `prisma/migrations/20270101040000_remove_store_domain/migration.sql` continha uma verificação que interrompia a instalação caso encontrasse estados antigos de cupons de loja ou pagamentos de mercadoria.
- Essa verificação pressupunha a existência de dados operacionais anteriores, incompatível com a premissa fundamental da APE: instalação em banco novo e vazio, sem histórico legado a preservar ou reconciliar.
- O bloco de verificação foi removido. A migração agora remove diretamente as estruturas de loja e os estados exclusivos desse domínio ao construir o schema inicial.
- Commit: `f944cace63779751d8f41c8ebc6d0e79af5028cc`.
- A validação da cadeia completa de migrations em PostgreSQL vazio deve confirmar a alteração. Não declarar CI aprovada antes da execução correspondente.
- Não fazer merge, deploy ou empacotar APK.


## 10.49. Remoção de preenchimento artificial de idempotência para cupons antigos (01/01/2027)

- A migração `prisma/migrations/20261127040000_coupon_idempotency/migration.sql` atribuía a registros preexistentes a chave artificial `legacy:<id>`.
- Como a APE será instalada em banco novo e vazio, não há cupons anteriores que precisem receber chaves de compatibilidade.
- A migração agora cria `idempotencyKey` como campo obrigatório desde a criação da tabela e mantém o índice único, sem UPDATE ou geração de identificadores para registros inexistentes.
- O código de emissão continua responsável por fornecer a chave real de idempotência em cada novo título.
- Commit: `1d8199a9d7a282ea9e484f075aad4139feb26620`.
- A alteração precisa passar novamente pela cadeia completa de migrations e pelos testes PostgreSQL em banco vazio antes de ser considerada validada.
- Não fazer merge, deploy ou empacotar APK.


## 10.50. Inicialização vazia da fila global de títulos Pix Prêmio (01/01/2027)

- A migration `20261127100000_coupon_queue_and_store_counter` criava um lote placeholder `queue-initial-*` com regra fixa antiga e também recalculava um contador de cupons por loja. A arquitetura aprovada não possui lojas, e a fila compartilhada deve aguardar uma regra explícita do Administrador Geral.
- A migration agora cria somente o estado global vazio: `currentBatchId = NULL`, sequência inicial 1, contador 0 e próxima sequência 1. O primeiro lote real é criado pelo fluxo de configuração/emissão com o tamanho e o número de ganhadores efetivamente configurados.
- O limite estrutural do contador foi alinhado ao limite de configuração do domínio (100.000), em vez do limite temporário antigo de 100.
- A migration posterior `20261129231000_reset_empty_legacy_global_queue_placeholder` foi mantida como no-op para preservar a ordem/histórico da cadeia, pois o placeholder deixa de ser criado na origem.
- Foram removidos o UPDATE que tentava reconstruir contagem de cupons por loja e a criação de lote fictício na instalação. Nenhum dado de usuário é reconciliado ou inventado.
- Commits: `6b6d7d2` (inicialização da fila) e `ce108a5` (remoção da limpeza obsoleta).
- A cadeia integral de migrations, os testes PostgreSQL e o build precisam passar novamente na CI antes de considerar a alteração validada.
- Não fazer merge, deploy ou empacotar APK.


## 10.51. Remoção de backfills de dados operacionais históricos inexistentes (01/01/2027)

A revisão da cadeia de migrations identificou operações de compatibilidade que só faziam sentido com registros de instalações anteriores. Como a APE será instalada em banco novo e vazio, foram removidas as transformações de dados abaixo, mantendo as alterações de estrutura necessárias:

- `20261024020000_dual_plate_draw`: removida a classificação/backfill de apostas antigas por formato de placa e a verificação de registros ambíguos. A estrutura temporária permanece apenas para ser retirada pela migration seguinte, que converte o domínio para jogo numérico.
- `20261025000000_receipt_after_confirmation`: removida a limpeza de códigos de recibo em compras pendentes inexistentes; permanece a alteração de nulabilidade.
- `20261109030000_simplify_cashier_material`: removida a tradução de flags antigas de impressora/papel e a reescrita de comissões em perfis CASHIER preexistentes. As colunas antigas continuam sendo removidas; novos cadastros usam as regras atuais da aplicação.
- `20261115010000_clear_closed_prize_pix_keys`: removida a limpeza de chaves Pix de solicitações antigas pagas/rejeitadas inexistentes; permanece a transição de coluna para nullable.
- `20261116010000_rename_quadra_to_milhar`: mantida a renomeação estrutural da coluna para milhar, removendo backfills de JSON em participações, intenções de compra e configurações/auditorias históricas inexistentes.

Commits: `42fc6c6`, `68c3139`, `903e410`, `4a1edb6` e `5a0f008`.

A cadeia completa deve ser validada novamente em PostgreSQL limpo. A remoção desses backfills é válida sob a premissa de instalação inicial vazia; não deve ser reaproveitada como procedimento de upgrade de uma instalação que contenha dados operacionais antigos. Não fazer merge, deploy ou empacotar APK.


## 10.52. Remoção de backfills adicionais de histórico inexistente (01/01/2027)

A segunda varredura da cadeia de migrations encontrou mais transformações destinadas a preservar registros de versões anteriores. Como o banco da APE começa vazio, os backfills foram retirados e as mudanças estruturais necessárias foram mantidas:

- `20261121010000_remove_unit_five_prize_categories`: removeu redistribuição de valores em participações/intents e reescrita de configurações antigas; mantém a remoção da coluna de categoria unitária aposentada.
- `20261122010000_prize_expiration_after_seven_days`: removeu tentativa de reconstruir data de publicação de sorteios anteriores; o fluxo atual registra a data quando o sorteio acontece.
- `20261201010000_coupon_prize_pool_bank_reserve`: removeu cópia de valores médios de lotes antigos para prêmios por ganhador; os novos sorteios gravam a alocação calculada na regra atual.
- `20261227010000_super_sena_cashier_remittance_wallet`: removeu geração de chaves `legacy:settlement:<id>`; a chave de idempotência passa a ser obrigatória desde a criação de cada novo fechamento.
- `20261231010000_coupon_winner_prize_amount`: removeu cópia de prêmio por ganhador a partir de lotes antigos inexistentes.
- `20261231020000_coupon_lucky_number`: o número do título passa a ser obrigatório desde a criação, sem ranqueamento artificial de cupons antigos.

Commits: `e839bad`, `ad119cc`, `693b3a7`, `5811e54`, `4dd9bfe` e `c5c619a`.

A cadeia completa precisa passar novamente em PostgreSQL vazio e nos testes de integração. Essas migrations deixam de servir como atualização de bases com histórico anterior; refletem exclusivamente a instalação limpa aprovada para a APE. Não fazer merge, deploy ou empacotar APK.


## 10.53. Remoção de configurações fixas e cópias de transferências históricas (01/01/2027)

A revisão adicional identificou três operações que criavam valores padrão ou cópias artificiais de registros antigos em domínios posteriormente retirados:

- `20261128010000_configurable_coupon_draw`: removida a inserção automática de configuração global 100/1. O sistema não deve começar com uma regra de sorteio fixa; o Administrador Geral precisa salvar explicitamente tamanho e ganhadores por lote.
- `20261129193000_per_store_coupon_rules`: removida a cópia dos parâmetros globais para registros Store. A entidade Store foi aposentada e não há lojas no banco inicial.
- `20261129210000_coupon_payout_transfer_attempts`: removida a cópia de cada pagamento antigo para uma tentativa de transferência artificial. Não existem pagamentos antigos; cada nova tentativa é criada pelo fluxo atual.

Commits: `3a2d390`, `b6fcada` e `422d9ca`.

A configuração de sorteio permanece ausente até ação explícita do Administrador Geral. A emissão deve continuar recusando operação enquanto a configuração global não existir. A cadeia de migrations precisa passar integralmente em PostgreSQL vazio antes de considerar esta etapa validada. Não fazer merge, deploy ou empacotar APK.


## 10.54. Snapshot de taxas de resgate sem dados legados artificiais (01/01/2027)

- A migration `20270101050000_coupon_payout_prize_fees` preenchia pagamentos e tentativas antigos com valores brutos iguais ao líquido e a versão artificial `LEGACY_NO_FEE_V1`.
- Como não existem resgates anteriores na APE, removi os dois UPDATEs. As cinco colunas do snapshot agora são obrigatórias desde a criação das tabelas/colunas, e cada novo pagamento/tentativa deve gravar os valores reais da regra vigente.
- Commit: `ef7b3f4`.
- A cadeia completa e os fluxos de criação de pagamentos devem ser validados pela CI em PostgreSQL vazio. Não fazer merge, deploy ou empacotar APK.


## 10.55. Datas obrigatórias nos fechamentos de caixa (01/01/2027)

- A migration `20261227010000_super_sena_cashier_remittance_wallet` adicionava `periodStartAt` e `businessDate` com datas artificiais de 1970. O fluxo atual de fechamento diário já calcula e fornece explicitamente ambas as datas a partir do período real do caixa.
- Removidos os defaults artificiais da migration e do schema Prisma. Todo novo fechamento precisa informar o início real do período e a data comercial; o banco não deve aceitar silenciosamente uma data substituta.
- A alteração é compatível com a instalação inicial em banco vazio e evita que outros caminhos de criação produzam fechamentos com datas falsas.
- Commits: `b7aafcf` (migration) e `149e640` (schema).
- A cadeia completa de migrations, geração/validação do Prisma Client, testes e build precisam passar na CI. Não fazer merge, deploy ou empacotar APK.


## 10.56. Reconciliação periódica de pagamentos Pix pendentes no Mercado Pago (01/01/2027)

- O fluxo de reconciliação canônica já era chamado pela consulta de status do caixa, mas não estava incluído no agendador interno. Uma compra cujo webhook não chegasse e cuja tela deixasse de consultar o status poderia permanecer pendente mesmo após o Mercado Pago aprovar o pagamento.
- Criado o endpoint interno protegido `/api/internal/mercadopago/reconcile`. Ele seleciona até 100 pagamentos Mercado Pago pendentes com referência externa persistida, compra ainda pendente e última atualização anterior a 15 segundos.
- Cada pagamento é reivindicado por compare-and-set usando o `updatedAt` lido. Execuções concorrentes não processam a mesma linha; o endpoint não cria cobranças nem transferências.
- A rotina chama `reconcilePixPaymentFromProvider`, que consulta o estado canônico no Mercado Pago, valida referência, moeda, valor e modalidade e delega aprovação à mesma transação idempotente usada pelo webhook. Assim, não há caminho paralelo de emissão.
- O worker interno chama essa rota a cada ciclo de 60 segundos. A rotina é opcional até que `MERCADOPAGO_RECONCILIATION_TOKEN` seja configurado com segredo independente de pelo menos 32 caracteres, tanto no ambiente da aplicação quanto no worker.
- Foram adicionados testes de autenticação, reivindicação concorrente, delegação ao reconciliador e falha parcial.
- Commits: `a8f3d4a` (endpoint), `bcf75db` (testes), `0a6d9e1` (agendador) e `3a69d8c` (documentação do segredo).
- A execução da CI correspondente ainda precisa concluir com sucesso antes de considerar a etapa validada.
- Não fazer merge, deploy ou empacotar APK.


## 10.57. Visibilidade administrativa de pagamentos Pix em conciliação (02/01/2027)

- A seção de conciliação administrativa agora distingue três situações: compra Pix Prêmio/Super Sena ainda pendente e aguardando rodada válida; compra concluída posteriormente pela reconciliação automática; e compra em estado terminal que exige revisão administrativa.
- A listagem apresenta produto, origem (vendedor ou cliente), valor da compra, valor do pagamento, estado interno, estado do pagamento, provedor e retorno/status do provedor, além do identificador de pagamento disponível na auditoria.
- A tela continua estritamente consultiva. Não emite títulos, não altera compras, não credita comissão, não inicia estornos e não permite marcar ocorrências como resolvidas manualmente.
- Essa separação é intencional: um pagamento aprovado após a compra atingir estado terminal não pode gerar um segundo título por ação administrativa improvisada. Antes de criar uma ação de resolução, é necessário definir e documentar a política financeira para esses casos (por exemplo, reembolso ou outro tratamento autorizado), com trilha de auditoria, idempotência e autorização explícita.
- Commit: `54a84b7`.
- A validação de TypeScript, testes, lint e build desta alteração deve ser concluída na CI antes de considerar a etapa validada.
- Não fazer merge, deploy ou empacotar APK.


## 10.58. Inclusão de estornos externos inesperados na conciliação administrativa (02/01/2027)

- A tela de conciliação também lista eventos `UNEXPECTED_EXTERNAL_REFUND_REPORTED`, gerados quando webhook ou consulta de status detecta um estorno no provedor fora do fluxo interno esperado.
- O evento é apresentado como incidente para revisão administrativa, sem interpretar a notificação externa como autorização para reverter título, participação, prêmio ou comissão.
- A rotina de registro continua idempotente e serializa o par compra/pagamento antes de verificar se a ocorrência já foi registrada.
- Nenhuma ação de estorno ou reversão foi adicionada à interface. A política financeira e operacional para esses incidentes continua pendente de aprovação explícita.
- Commit: `f35a80d`.
- A CI completa deve validar a alteração antes de considerá-la concluída.
- Não fazer merge, deploy ou empacotar APK.


## 10.59. Cobertura do estorno externo no fallback de consulta (02/01/2027)

- Foi acrescentado teste para o caminho de consulta de status (status_fallback) quando o Mercado Pago informa uma ordem como estornada.
- O teste garante que a ocorrência seja encaminhada ao registro idempotente de incidente e que o fluxo não confirme pagamento nem cancele/reverta automaticamente a compra.
- A cobertura do webhook e a cobertura do fallback agora verificam separadamente os dois pontos de entrada que detectam o estorno.
- Monitoramento periódico de pagamentos já confirmados não foi habilitado nesta etapa. O modelo atual não tem campo de controle de última consulta; consultar todos os pagamentos confirmados a cada ciclo poderia multiplicar chamadas ao provedor sem limite operacional definido. A frequência, janela de monitoramento e capacidade/rate limit precisam ser definidos antes de implementar essa rotina.
- Commit: 2d4f214.
- A CI completa deve validar a alteração antes de considerá-la concluída.
- Não fazer merge, deploy ou empacotar APK.


## 10.60. Precedência de estado de estorno na transação Pix (02/01/2027)

- A classificação do estado do pedido Mercado Pago agora reconhece também um estado terminal de estorno informado na transação de pagamento, mesmo quando o pedido ainda apresenta estado geral processado.
- Estados terminais do pedido continuam tendo precedência; na ausência deles, um estado terminal da transação tem precedência sobre estados não terminais.
- Foi acrescentado teste unitário para impedir que uma transação estornada seja tratada como aprovação.
- Essa mudança melhora a detecção nos caminhos de webhook e fallback; não realiza reversão financeira nem altera títulos.
- A CI completa deve validar a alteração.
- Não fazer merge, deploy ou empacotar APK.


## 10.61. Persistência do estado efetivo classificado no webhook Mercado Pago (02/01/2027)

- A auditoria identificou que o webhook já classificava corretamente um estorno informado pela transação mesmo quando o pedido permanecia como `processed`, mas persistia em `Payment.providerStatus` o estado bruto do pedido (`order.status`).
- O webhook agora persiste o estado efetivo retornado por `classifyPixOrderStatus`, mantendo alinhados o registro interno do pagamento, o incidente de estorno e o caminho de reconciliação por consulta.
- Foi acrescentado teste de rota para o cenário pedido `processed` + transação `refunded`, verificando que o status persistido é `refunded` e que o incidente administrativo é registrado sem reversão.
- Não há alteração de saldo, título, prêmio, comissão ou transferência.
- A CI completa deve validar esta alteração.
- Não fazer merge, deploy ou empacotar APK.

## 10.62. Valor individual correto na expiração de títulos Pix Prêmio (02/01/2027)

- A rotina de expiração do Pix Prêmio registrava o valor médio do lote (`CouponBatch.prizePerWinnerCents`) como valor do prêmio expirado.
- A emissão pode distribuir o resto indivisível da divisão entre ganhadores, atribuindo valores individuais em `Coupon.prizeAmountCents`. Por isso, o valor médio do lote pode diferir do valor efetivamente atribuído ao título.
- A consulta de expiração agora prioriza o valor individual persistido no cupom e usa o valor-base do lote somente como fallback (`COALESCE`). O total e o evento de auditoria passam a refletir o prêmio real daquele título.
- O teste de expiração usa valor individual de R$ 25,01 enquanto o valor-base do lote é R$ 25,00, verificando o total correto.
- Nenhuma regra de sorteio, prazo, elegibilidade ou transferência foi alterada.
- Não fazer merge, deploy ou empacotar APK.

## 10.63. Rejeição definitiva registrada no reprocessamento administrativo de prêmio (02/01/2027)

- A rota de nova tentativa autorizada pelo Administrador Geral agora distingue rejeições definitivas do Asaas de respostas ambíguas.
- Respostas de negócio `invalid_action` e HTTP 4xx definitivos (exceto timeout, conflito e rate limit) gravam a tentativa como `FAILED/REJECTED`, atualizam a solicitação principal e registram auditoria.
- Timeout, HTTP 5xx, conflito e rate limit permanecem em `PROCESSING` para conciliação; não são tratados como prova de que o Asaas deixou de criar a transferência.
- Foi acrescentado teste para rejeição definitiva, incluindo persistência dos estados e evento de auditoria. A cobertura existente de timeout continua verificando que o estado permanece reservado.
- Não há reenvio automático, alteração de valor, taxa ou destino Pix.
- Não fazer merge, deploy ou empacotar APK.


## 10.64 — Reivindicação atômica da conciliação de transferências Asaas

A rotina de conciliação de tentativas de transferência de prêmios agora reivindica cada tentativa por compare-and-set: a atualização de `lastReconciledAt` exige que o valor ainda seja exatamente o observado na leitura inicial, além do status `PROCESSING` ou `UNKNOWN`. Se outro worker já atualizou o cursor, a atualização retorna zero linhas e o worker concorrente encerra o processamento daquela tentativa sem consultar o Asaas nem chamar o webhook.

A mudança evita consultas e processamento simultâneos redundantes da mesma tentativa quando dois ciclos do scheduler se sobrepõem. Não altera o valor, a chave Pix, o estado financeiro ou as regras de confirmação; o webhook canônico e suas proteções idempotentes continuam responsáveis pela liquidação. Foi incluído teste que simula uma tentativa já reivindicada por outro worker e confirma que não há consulta ao provedor nem chamada do webhook.

A correção não reivindica ainda os fluxos separados de lotes numéricos e saques da carteira; eles permanecem sujeitos à avaliação específica de concorrência. Nenhuma transferência é criada ou reenviada pela rotina de conciliação.


## 10.65. Reivindicação atômica dos lotes numéricos e saques na conciliação Asaas

A conciliação dos lotes de prêmios numéricos da Super Sena e dos saques da carteira agora usa um cursor próprio `lastReconciledAt`, com comparação e atualização atômicas antes de qualquer consulta ao Asaas. O worker só prossegue se o registro ainda tiver o mesmo cursor que foi lido; se outro ciclo já reivindicou o item, a atualização afeta zero linhas e o worker não consulta o provedor nem chama o webhook para aquele item.

O cursor dedicado foi adicionado aos modelos `PrizePaymentBatch` e `Withdrawal`. A seleção prioriza registros nunca conciliados e, em seguida, os mais antigos, permitindo que itens com falha ou sem transferência encontrada avancem na fila e sejam revisitados em ciclos posteriores. O campo não representa estado financeiro nem altera a transferência.

Foram preservadas as vinculações por ID do Asaas, a consulta canônica do provedor e o processamento pelo webhook existente. A rotina continua sem criar ou reenviar transferências. A alteração precisa passar pela CI completa antes de ser considerada validada; não fazer merge, deploy ou empacotar APK.


## 10.66. Tratamento de rejeições definitivas na criação de saques Asaas

A criação de saques da carteira agora distingue rejeições HTTP definitivas do Asaas de respostas ambíguas. Respostas 4xx são consideradas definitivas, exceto timeout (408), conflito (409), too early (425) e rate limit (429); o código explícito `invalid_action` também é tratado como rejeição definitiva. Respostas 5xx, falhas de rede, timeout, conflito e limitação de taxa continuam em `PROCESSING`, com a reserva preservada para conciliação.

Quando a rejeição é definitiva e o saque ainda está `PROCESSING` sem ID de transferência, a transação marca o saque como `FAILED`, devolve o valor reservado à carteira, registra histórico, notificação e auditoria. A rejeição por saldo insuficiente da conta da plataforma mantém adicionalmente o bloqueio de uma hora e o alerta operacional já existentes. As demais rejeições não aplicam esse bloqueio.

O classificador tem testes para respostas definitivas e ambíguas. Nenhuma resposta incerta libera saldo, nenhuma transferência é reenviada automaticamente e o webhook continua sendo a fonte canônica para confirmar transferências.

## 10.67. Snapshot consistente no fechamento diário do vendedor

A auditoria da concorrência entre confirmação Pix e fechamento identificou uma condição de corrida: o fechamento obtinha o lock do vendedor dentro de uma transação SERIALIZABLE. Se a confirmação de uma venda já estivesse segurando o mesmo lock, o snapshot serializável do fechamento poderia ter sido estabelecido antes da confirmação terminar. Depois de aguardar o lock, as consultas seguintes ainda poderiam usar o snapshot anterior e deixar de incluir uma venda cuja confirmação ocorreu antes do limite das 18h.

O fechamento diário agora usa READ COMMITTED junto do lock explícito da linha do vendedor. Como todos os caminhos de venda e confirmação do vendedor também adquirem esse mesmo lock antes de efetivar a venda, as consultas executadas depois da aquisição do lock recebem um snapshot atualizado e a janela financeira fica corretamente ordenada: ou a venda confirma antes do fechamento e entra nele, ou o fechamento obtém o lock primeiro e a confirmação fica para o período seguinte.

Foi acrescentado teste de integração PostgreSQL que enfileira a confirmação Pix antes do fechamento, mantém ambos aguardando o mesmo lock e verifica que a venda e sua comissão entram no fechamento cujo limite ainda não havia passado no momento da confirmação.

A alteração não muda preço, comissão, modalidade de pagamento, provedor, valor de repasse ou regra de carteira. A CI completa, incluindo o teste de concorrência PostgreSQL, precisa passar antes de considerar a correção validada. Não fazer merge, deploy ou empacotar APK.

## 10.68. Sincronização determinística do teste de concorrência do fechamento (02/01/2027)

A primeira execução da CI após a alteração 10.67 falhou exclusivamente no novo teste PostgreSQL: o fechamento foi criado com vendas Pix zeradas, indicando que o teste não havia comprovado a ordem em que a confirmação e o fechamento entraram na fila do lock. O teste utilizava pausas fixas de 100 ms, que não garantem a ordem das transações em um runner compartilhado.

O teste foi ajustado para usar uma sessão PostgreSQL identificada por `application_name` e consultar `pg_stat_activity`. Agora ele só inicia o fechamento depois de confirmar que a transação de confirmação está aguardando o lock do vendedor; em seguida, só libera a transação bloqueadora quando ambas as operações estiverem efetivamente enfileiradas. Também verifica que exatamente um fechamento foi criado.

Essa alteração corrige a determinística da reprodução de concorrência; não altera o fluxo financeiro de produção nem relaxa as asserções de venda e comissão. A nova CI completa precisa passar antes de validar a correção 10.67. Não fazer merge, deploy ou empacotar APK.

### 10.69 — Criação explícita das participações numéricas na confirmação Pix

- A CI #871 confirmou que a corrida entre confirmação Pix e fechamento diário já ultrapassava a etapa de espera pelo lock, mas encontrou uma falha de integridade referencial ao criar linhas numéricas por meio de escrita aninhada na confirmação.
- A confirmação agora persiste primeiro a participação e, em seguida, cria suas linhas numéricas referenciando explicitamente o ID persistido, dentro da mesma transação. A atomicidade da confirmação é preservada.
- Esta alteração não modifica preço, regra de sorteio, comissão, fechamento ou provedor de pagamento.
- A correção só será considerada validada após nova execução completa dos testes PostgreSQL de integração e do build.
