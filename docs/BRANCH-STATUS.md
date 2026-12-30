# Estado do projeto — APE

**Atualizado em:** 2026-12-30  
**Repositório:** `uniarcombr-ui/APE`  
**Branch de trabalho autorizada:** `feature/meu-vale-pix-desenvolvimento`

## Estado e limites de entrega

- O desenvolvimento, a auditoria e as correções desta etapa devem permanecer na branch indicada acima.
- Não fazer merge em `main`, publicar release ou executar deploy sem autorização expressa.
- Não alterar dados de produção nem executar migrações em produção.
- Não importar dados operacionais, usuários, vendas, sorteios, resultados, prêmios, saldos ou comissões de sistemas anteriores.
- Preservar os documentos de origem em `docs/originais/`; mudanças nas especificações vigentes devem ser feitas nos documentos ativos e acompanhadas de testes.

## Direção atual do produto

A plataforma é **APE — Assessoria de Promoção e Eventos**, com dois produtos vigentes: **Pix Prêmio** e **Super Sena**. Referências a módulos antigos de Eventos/Sorteios não representam escopo ativo.

As regras comerciais e operacionais atuais estão descritas nos documentos específicos de cada produto e em `docs/DECISAO_PRECOS_E_GRUPO_CONFIGURAVEIS.md`. A arquitetura técnica e a estrutura do código estão documentadas em `ARCHITECTURE.md`.

## Estado da implementação

- Os preços dos produtos são configuráveis pelo Administrador Geral para novas compras; compras existentes preservam seus valores registrados.
- O tamanho dos novos grupos Pix Prêmio é configurável; grupos existentes preservam seu snapshot.
- A configuração de ganhadores por grupo permanece fixa em um.
- O APK Android possui estrutura nativa Kotlin e fluxo de impressão Bluetooth/ESC-POS. As opções PIX/DINHEIRO e partes do menu ainda não devem ser consideradas fluxos financeiros integralmente integrados sem validação específica.
- A documentação funcional descreve comportamento esperado; não comprova por si só que cada fluxo esteja implementado e testado.

## Validação

A validação durante esta etapa abrange Prisma, TypeScript, lint, testes, PostgreSQL descartável e build web. A compilação/geração do APK fica fora dos gates até a conclusão e autorização expressa. Consultar a execução de CI vinculada ao commit mais recente da branch. Uma execução de CI de commit anterior não valida alterações posteriores.

## Auditoria e correções em andamento

- A alocação de compras pagas do Super Sena foi corrigida para validar o valor persistido da compra, sem exigir o antigo total fixo de 500 centavos. Foi acrescentado teste PostgreSQL com total configurado de 700 centavos.
- O prazo do ganhador do Pix Prêmio permanece de sete dias. O scheduler agora marca como expirado o prêmio não resgatado, sem transferir o direito de resgate à loja. A rota de saque de prêmio expirado pela loja está desativada (HTTP 410).
- Novas solicitações de resgate por mercadoria e de saque de prêmio expirado pela loja foram bloqueadas no serviço. Os registros/enumerações antigos permanecem preservados para não apagar histórico; a reconciliação de transferências antigas continua separada.
- **Falha contábil identificada:** a expiração altera o estado do título para `EXPIRED` e registra um `AuditEvent`, mas não cria lançamento financeiro de transferência/reconhecimento do prêmio expirado para a APE. O modelo `LedgerEntry` exige `userId` e representa a carteira de usuários/cambistas; não existe no schema atual um razão financeiro próprio da plataforma para esse movimento. O painel geral conta títulos expirados, mas não consolida o valor monetário expirado. Portanto, a regra "o prêmio não resgatado fica destinado à plataforma" ainda não está comprovada contabilmente nem implementada como lançamento financeiro.
- A interface de loja que oferecia saque após 30 dias foi removida do painel, a rota antiga responde HTTP 410 e os registros históricos de pagamentos à loja permanecem preservados para consulta administrativa.
- **Pendente de implementação:** definir e implementar um lançamento financeiro idempotente e auditável para o prêmio expirado (com origem no grupo/título, valor, data de vencimento e destino contábil APE), além de indicadores monetários no painel. Não criar crédito na carteira do cambista nem simular receita sem um modelo contábil explícito.
- O webhook do Mercado Pago registra duas ocorrências de pagamento aprovado sem emissão automática: `PIX_PAYMENT_APPROVED_AFTER_PURCHASE_TERMINAL` (compra já terminal) e `PIX_PAYMENT_APPROVED_WITHOUT_AVAILABLE_ROUNDS` (sem rodada válida no instante da confirmação). Ambas preservam a compra sem emitir título/participação.
- Foi incluída no painel do Administrador Geral a seção **Conciliação de pagamentos Pix**, que lista até 100 ocorrências recentes, identifica compra/produto/valor/situação e exibe o retorno do provedor. A tela é deliberadamente somente de consulta: não confirma compra, não emite título, não altera status e não inicia estorno.
- O registro de `PIX_PAYMENT_APPROVED_AFTER_PURCHASE_TERMINAL` agora serializa notificações concorrentes por meio de lock transacional sobre a compra e o pagamento antes da consulta ao histórico, evitando a criação duplicada do evento para a mesma compra. Foram adicionados testes específicos para verificar a ordem do lock e a não criação de um segundo evento quando já existe registro.
- **Pendente:** definir procedimento administrativo formal e auditável para resolver financeiramente essas ocorrências (por exemplo, restituição ou outra destinação aprovada), com autorização, prevenção de duplicidade e registro do resultado. Até essa definição, nenhuma ação financeira manual foi criada e a fila não deve ser considerada resolvida apenas por estar visível no painel.
- A execução CI **#228**, vinculada ao commit `e51ddc82306eea1f553cd748ffb7919de1b8d421`, concluiu com sucesso no job `quality`: validação Prisma, geração do client, TypeScript, testes unitários e de rotas, lint, migrações em PostgreSQL limpo, testes de integração PostgreSQL e build de produção web. A execução #227 foi cancelada pela chegada do commit de testes seguinte; a #228 validou o commit `e51ddc8`. Essa validação não inclui geração ou empacotamento de APK.
- **Auditoria do fluxo de venda em dinheiro do Pix Prêmio:** a tela atual `CashierWorkspace` oferece o formulário operacional apenas para Super Sena e mostra Pix Prêmio como fluxo ainda não conectado. Existe uma rota legada `POST /api/cashier/coupons` que recebe `purchaseAmountCents` do cliente e chama `issueCoupon` diretamente, sem criar o registro `Purchase` usado pelo fechamento diário; o componente `CashierCouponForm` ainda usa essa rota e a nomenclatura antiga de cupom/compra. Em paralelo, o endpoint `POST /api/cashier/coupons/pix` cria uma `Purchase` Pix de Pix Prêmio com preço global, mas não há rota equivalente de dinheiro integrada à tela oficial. **Lacuna confirmada:** o fluxo de dinheiro Pix Prêmio não está integrado de ponta a ponta ao contrato atual de compra, preço configurado, registro de venda, fechamento das 18h e carteira consolidada. Não ligar o formulário antigo à maquininha nem converter a rota legada sem definir migração/compatibilidade dos registros e preservar a fila global e os históricos.
- **Auditoria dos cálculos de comissão e da carteira consolidada (30/12/2026):** no Super Sena, `calculateCashierSettlement` soma registros `CashierCommission` ligados a `Purchase` confirmada e o fechamento grava `CASHIER_COMMISSION_CREDIT` em `LedgerEntry`, inicialmente bloqueado quando há venda em dinheiro; a quitação da cobrança libera somente os créditos daquele fechamento e produto. No Pix Prêmio, `Coupon` guarda `commissionRateBasisPoints` (20%) e `platformFeeCents` (30%) como snapshots por título, mas não possui relação com `CashierCommission` nem com `LedgerEntry`. O ramo Pix Prêmio de `confirmPixPayment` emite o título e confirma `Payment`/`Purchase`, sem criar comissão financeira; `calculateCashierSettlement` consulta somente `CashierCommission` vinculada a `Purchase`, portanto não apura a comissão dos títulos Pix Prêmio. A rota da carteira soma apenas `LedgerEntry`, então a comissão Pix Prêmio não aparece no saldo consolidado nem pode ser liberada por quitação. **Lacuna confirmada:** os percentuais comerciais 50%/30%/20% estão refletidos parcialmente no cálculo/snapshot do título, mas o crédito de 20% do cambista ainda não chega à carteira. Não criar lançamento retroativo nem converter `Coupon` em `Purchase` de forma destrutiva; a implementação precisa reconciliar cada título com sua compra de origem, usar base/percentual gravados no snapshot, gerar fechamento e cobrança idempotentes e vincular o crédito à cobrança Pix Prêmio.
- **Auditoria do fechamento diário e da maquininha (30/12/2026):** o worker `src/app/api/internal/cashier-settlement/route.ts` chama exclusivamente `processDueSuperSenaCashierClosures` e `processSuperSenaRemittanceCharges`. O serviço `src/modules/automatic-cashier-settlement.ts` cria fechamentos e cobranças de repasse somente para `SUPER_SENA`; a rota administrativa de confirmação manual também rejeita cobranças de outro produto. A interface do cambista carrega histórico de fechamento filtrado para Super Sena e informa explicitamente que a situação financeira do Pix Prêmio será integrada em etapa posterior. Não foi localizado fluxo equivalente de fechamento/repasse diário para `PIX_PREMIO` no código auditado. **Lacuna confirmada:** `docs/INTEGRACAO_PRODUTOS_APE.md` determina fechamento individual diário às 18h para os dois produtos e carteira única consolidada; a implementação atual não comprova esse fechamento para Pix Prêmio. Não ampliar o worker Super Sena nem criar cálculo/cobrança Pix Prêmio por analogia: primeiro conferir a regra econômica e o fluxo de comissão próprios do Pix Prêmio, depois implementar com testes de isolamento e idempotência.
- **A implementação ainda não está concluída:** permanecem a definição contábil dos prêmios expirados, o procedimento de resolução dos pagamentos em conciliação e a auditoria funcional/integral dos fluxos Android e demais módulos. Não considerar o projeto pronto para entrega antes dessas etapas e da validação final da branch.

## Documentos legados

Documentos identificados como históricos, supersedidos ou de sistemas anteriores não devem ser tratados como especificação atual. Em caso de conflito, verificar a decisão vigente e a implementação real; registrar a reconciliação no documento ativo correspondente.
