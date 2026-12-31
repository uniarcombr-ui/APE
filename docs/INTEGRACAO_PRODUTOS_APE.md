# Arquitetura de integração dos produtos APE

**Status:** documento de integração e lacunas operacionais. Não usar como prova de implementação integral; conferir cada item com o código e CI. As regras configuráveis de preço e tamanho do grupo estão descritas em `ARCHITECTURE.md` e `docs/DECISAO_PRECOS_E_GRUPO_CONFIGURAVEIS.md`.  
**Repositório oficial de trabalho:** uniarcombr-ui/APE  
**Branch documental:** feature/meu-vale-pix-desenvolvimento  
**Produtos:** Pix Prêmio e Super Sena

## 1. Objetivo

Integrar Pix Prêmio e Super Sena como dois produtos de uma única plataforma APE. **A única diferença entre eles está nas regras próprias do produto: emissão/numeração, modalidade de sorteio e cálculo/distribuição dos prêmios.** Todo o restante é infraestrutura e regra comum: pagamentos de títulos, resgate de prêmios, transferências, carteira e comissões dos cambistas, fechamento financeiro, cobranças, bloqueios, administração, autenticação, segurança, auditoria, conciliação e integrações. Não criar implementações paralelas nem regras financeiras diferentes por produto quando a regra comum já atende aos dois. Cada lançamento pode manter `productCode` como identificação de origem e relatório, sem duplicar serviços, carteiras ou fluxos.

Os documentos funcionais que definem cada produto são:
- docs/PIX_PREMIO.md
- docs/SUPER_SENA.md

Em caso de conflito sobre regras próprias do produto, prevalece seu documento funcional atualizado. As regras comuns de acesso, cambista e operação financeira deste documento aplicam-se aos dois.

## 2. Maquininha/APK como acesso operacional único

- A maquininha/APK é o acesso operacional único do cambista aos dois produtos.
- A página principal do aplicativo apresenta Pix Prêmio e Super Sena, cada um com sua interface de operação/jogo.
- O aplicativo contém menu do Cambista e, conforme perfil e permissões, menu de Administração.
- O APK existente deve ser auditado e adaptado para os dois produtos, incluindo autenticação, emissão, consulta, impressão, resgate e menu financeiro pertinente.
- As interfaces web também devem ser adaptadas à estrutura unificada.
- O Super Sena continua oferecendo jogo online pelo jogador, utilizando/adaptando a área de jogador existente. A maquininha unificada não elimina o canal online.

## 3. Identidade e cadastro do cambista

- O Administrador Geral cria cada cambista.
- O cambista possui uma única conta/login para os dois produtos.
- O cambista pode autenticar-se em quantas maquininhas tiverem o aplicativo instalado.
- A conta é vinculada ao usuário, não ao dispositivo. Todas as maquininhas autenticadas com o mesmo login refletem os mesmos movimentos, caixa, cobranças, carteira, comissão, bloqueios e disponibilidade para saque.
- A antiga área de administrador da loja do Pix Prêmio deve ser enquadrada como área de cambista quando corresponder à função operacional. Não manter perfis ou áreas paralelas por produto para a mesma função.
- A padronização não concede privilégios automáticos: permissões contextuais por produto, função e escopo são validadas pelo servidor.
- O Administrador Geral mantém controle global.

## 4. Menu comum do Cambista

O menu comum deverá oferecer, conforme permissões:
- consulta de movimentos operacionais e financeiros;
- demonstrativo e histórico de caixa/fechamento;
- comissão acumulada de todos os produtos, com identificação da origem de cada lançamento;
- uma única carteira digital consolidada por cambista, exibindo o total disponível e o total bloqueado;
- uma única solicitação de saque via Pix sobre o saldo disponível acumulado de todos os produtos;
- consulta e pagamento das cobranças de repasse geradas pela plataforma, via QR Code;
- consulta e registro de despesas nos fluxos autorizados.

A interface, a carteira e as regras de comissão do cambista são comuns aos dois produtos. A comissão do cambista é de 20% em ambos. O `productCode` identifica a origem dos lançamentos e permite relatórios, mas não justifica criar carteiras, rotinas de comissão ou fluxos de saque distintos. Regras de distribuição do prêmio podem variar somente quando fizerem parte da modalidade de premiação própria do produto.

## 5. Fechamento diário e apuração automáticos

- O fechamento é individual por cambista/login e executado automaticamente a cada ciclo de 24 horas, no encerramento diário às **18h**, no horário de Brasília (`America/Sao_Paulo`).
- O fechamento não é por maquininha, loja, grupo ou rodada; cada cambista possui seu próprio ciclo de apuração.
- O servidor apura os movimentos e aplica a regra financeira comum da plataforma, incluindo comissão de 20% do cambista. O produto de origem é registrado para rastreabilidade, não para criar cálculos paralelos.
- O fechamento financeiro diário às 18h é independente dos ciclos de grupo/sorteio dos produtos. No Pix Prêmio, grupos são sorteados ao completar a capacidade `batchSize` gravada no grupo (default inicial 200); no Super Sena, os sorteios seguem a programação contínua de 15 minutos. O fechamento de caixa não pausa, fecha, adia, antecipa ou condiciona nenhum sorteio.
- O demonstrativo completo fica disponível ao cambista.
- A comissão de 20% é lançada na carteira digital única do cambista no fechamento comum, com referência ao produto de origem. O crédito fica bloqueado enquanto houver repasse pendente do fechamento correspondente; a quitação libera o crédito já lançado, sem gerar novo crédito.
- O sistema gera e disponibiliza a cobrança de repasse, com valor exato, identificador único e QR Code.
- Fechamento, cobrança, cálculo e lançamento de comissão são automáticos. O Administrador Geral não precisa realizar apuração ou cálculo manual.

## 6. Quitação automática e desbloqueio

- Quando o cambista paga a cobrança por Pix e o servidor recebe confirmação efetiva e validada, o sistema registra a quitação, libera na carteira única somente os créditos bloqueados vinculados àquela cobrança e desbloqueia as operações do produto correspondente. O saldo disponível passa a compor o total consolidado para saque, junto com valores liberados dos demais produtos.
- A geração, exibição ou leitura do QR Code não confirma pagamento.
- A atualização é vinculada ao login do cambista e reflete-se em todas as maquininhas.
- O bloqueio segue a situação financeira do cambista e as regras comuns de operação da plataforma. Não duplicar mecanismos de bloqueio por produto; quando a regra exigir identificar a origem da pendência, usar os vínculos do fechamento e dos lançamentos.
- A confirmação, quitação, liberação e desbloqueio devem ser transacionais, idempotentes e auditáveis.

## 7. Única intervenção manual do Administrador Geral

A única ação financeira manual de rotina é confirmar o recebimento quando o cambista pagar presencialmente, fora da confirmação automática do provedor.

- O Administrador Geral acessa a cobrança/fechamento, confere o recebimento integral e registra a confirmação.
- O registro deve identificar cambista, produto, fechamento, cobrança, valor, administrador responsável e data/hora, além de referência/observação quando aplicável.
- A confirmação exige permissão administrativa e não pode ser feita pelo próprio cambista.
- Depois da confirmação manual, o servidor executa automaticamente a quitação, libera na carteira única somente os créditos bloqueados vinculados àquela cobrança e desbloqueia as operações correspondentes em todas as maquininhas.
- Não há etapa manual adicional para apurar, creditar comissão ou desbloquear.
- Não permitir baixa parcial quando a regra do fechamento exigir quitação integral. Divergências permanecem pendentes.
- O Administrador Geral acompanha o sistema financeiro por painéis e relatórios, sem apurar manualmente pagamentos confirmados automaticamente.

## 8. Provedores financeiros — configuração provisória e arquitetura substituível

- **Configuração provisória — entrada:** Mercado Pago para pagamentos/compra de títulos dos dois produtos. **Configuração provisória — saída:** Asaas para todos os saques e transferências para fora da APE. Esta divisão é temporária e permanece válida até que seja escolhido um único provedor que atenda adequadamente aos dois fluxos. Toda compra de Título de Capitalização, Pix Prêmio ou Super Sena, paga via Pix, usa a API do Mercado Pago. O backend cria a cobrança e somente confirma a compra/emite ou aloca o título após confirmação efetiva, validada e idempotente do pagamento. A venda recebida em dinheiro pelo cambista continua registrada como modalidade CASH, não como transferência de saída.
- **Objetivo futuro:** substituir os dois provedores por um único provedor, caso seja encontrado um que atenda aos requisitos de recebimento e de saída. Essa substituição dependerá de decisão expressa e não deve ser presumida nem iniciada automaticamente. Todas as transferências de saída são executadas pelas APIs do Asaas, sem exceção, incluindo o pagamento de prêmios Pix do Pix Prêmio e do Super Sena e o saque via Pix da carteira digital consolidada do cambista.
- **Resgate de prêmio:** todo prêmio dos dois produtos é pago exclusivamente por transferência Pix ao ganhador, dentro da plataforma APE. O ganhador lê o QR Code do Título de Capitalização, informa sua chave Pix e solicita o resgate; o backend valida título, resultado, elegibilidade, prazo, valor e chave, registra a solicitação de forma transacional/idempotente e só conclui o pagamento após confirmação canônica do Asaas.
- **Saque da carteira do cambista:** a carteira é única e consolidada entre os produtos; toda solicitação de saque usa a API do Asaas e somente pode utilizar o saldo disponível, excluindo valores bloqueados.
- Não existe prêmio em dinheiro físico, mercadoria, retirada presencial, entrega externa ou pagamento direto por cambista/loja. CASH refere-se somente à modalidade de venda em dinheiro recebida pelo cambista, nunca à modalidade de pagamento de prêmio.
- **Diretriz arquitetural:** manter os provedores atrás de adaptadores/contratos de integração separados por capacidade (recebimento e transferência de saída). As regras de negócio, compras, prêmios e carteira não devem depender diretamente de SDKs, nomes de provedores, formatos de webhook ou identificadores específicos do Mercado Pago/Asaas. Preservar referências externas, idempotência, webhooks e reconciliação por operação. Não compartilhar cobrança de compra com transferência de prêmio. A arquitetura deve permitir trocar os adaptadores ou apontar ambos os fluxos para um único provedor futuramente, sem reescrever os domínios financeiros.
- Não ativar pagamentos ou transferências reais em produção, não alterar credenciais e não realizar deploy sem autorização operacional expressa.

- **Regra transversal obrigatória de premiação:** os únicos prêmios disponíveis na APE são prêmios pagos via Pix. Todo resgate acontece exclusivamente pela plataforma, mediante leitura do QR Code do Título de Capitalização e informação da chave Pix pelo ganhador. Nenhum operador, cambista ou loja pode entregar, pagar ou liquidar prêmio por fora da plataforma.

## 9. Fronteiras de domínio, nomenclatura e dados

- A nomenclatura comercial oficial é **Pix Prêmio** e **Super Sena**.
- Os dois produtos emitem **Títulos de Capitalização**. Não usar “cupom”, “bilhete”, “aposta” ou “comprovante” para nomear o documento entregue ao participante.
- O Título de Capitalização do Pix Prêmio exibe **Nº DO GRUPO** e **Nº DA SORTE**. O Título de Capitalização do Super Sena exibe somente **Nº DA SORTE**, com seis algarismos.
- APE — Assessoria de Promoção e Eventos é a mantenedora e aparece no rodapé, não como nome principal do produto.

- Pix Prêmio usa grupo global e realiza um sorteio por grupo, com somente um ganhador. O grupo é sorteado automaticamente ao completar a capacidade `batchSize` gravada no grupo.
- Super Sena usa números da sorte de seis algarismos e sorteios numéricos que podem contemplar vários ganhadores no mesmo sorteio, nas categorias dezena, centena, milhar, quina e sena. A frequência e os critérios do sorteio pertencem à regra específica do produto.
- Fechamento financeiro e sorteios são processos independentes: não compartilhar gatilhos, estados de conclusão ou dependências. O fechamento de caixa não fecha nem altera grupos ou rodadas.
- Identidade e acesso podem ser compartilhados, mas operações e permissões são contextualizadas por produto.
- Os registros operacionais e resultados identificam o produto de origem, mas os serviços de pagamento, resgate, comissão, fechamento, cobrança e saque são comuns. Cada cambista possui uma única carteira e um único fluxo de saque consolidado.
- A APE será instalada com banco de dados novo e vazio. Não importar usuários, lojas, produtos, mercadorias, títulos, vendas, sorteios, resultados, prêmios, saldos, comissões, cobranças ou qualquer histórico de sistemas anteriores. As migrations devem definir o schema inicial limpo da plataforma; não há obrigação de preservar dados operacionais que nunca serão importados.

## 10. Resultado da auditoria técnica — 29/12/2026

### 10.1 Componentes confirmados
- O schema possui `CashierSettlement.productCode`, `CashierRemittanceCharge.productCode` e `LedgerEntry.productCode`, permitindo separar apurações e cobranças por produto e manter uma carteira única.
- `src/modules/automatic-cashier-settlement.ts` implementa fechamento às 18h no fuso `America/Sao_Paulo`, catch-up, lançamento de comissão bloqueada, cobrança do valor bruto em dinheiro e reconciliação Mercado Pago, mas as funções existentes são exclusivamente `processDueSuperSenaCashierClosures` e `processSuperSenaRemittanceCharges`.
- A rota `src/app/api/internal/cashier-settlement/route.ts` chama somente essas funções do Super Sena; o worker interno a executa em ciclos de um minuto.
- `src/app/api/cashier/remittances/route.ts` e `src/app/api/admin/cashier-remittances/route.ts` filtram exclusivamente `SUPER_SENA`.
- `src/modules/cashier-remittance.ts` libera somente lançamentos de comissão `SUPER_SENA` quando a cobrança é quitada.
- A carteira `src/app/api/cashier/wallet/route.ts` agrega lançamentos dos produtos e permite saque consolidado; os registros mantêm `productCode`.
- A confirmação de compra Pix Prêmio via Mercado Pago emite o título atomicamente na fila global, mas não cria lançamento de comissão no fechamento diário.

### 10.2 Lacunas confirmadas — Pix Prêmio
- A emissão em dinheiro usa `issueCoupon` diretamente e persiste `Coupon`, mas `Coupon` não possui campo de modalidade de pagamento nem vínculo com `Purchase`. Assim, o fluxo atual não oferece base inequívoca para apurar vendas CASH por período e separá-las de títulos pagos via Pix.
- A confirmação Pix Prêmio não cria `CashierCommission` nem `LedgerEntry`; isso evita duplicar o rateio na confirmação, mas não existe serviço posterior que agregue os 20% do cambista no fechamento das 18h.
- Não existe fechamento Pix Prêmio, `CashierRemittanceCharge` com `productCode=PIX_PREMIO`, reconciliação de cobrança, liberação de comissão ou filtro de cobrança no menu do cambista/admin para essa modalidade.
- Portanto, não está implementado o bloqueio/desbloqueio independente do Pix Prêmio por quitação diária do repasse. A carteira única, por si só, não supre esse fluxo.

### 10.3 Correção necessária antes de ativação
1. Persistir a origem e o estado financeiro de cada nova emissão Pix Prêmio por meio de uma compra canônica, sem alterar a fila global.
2. Como o banco será novo e não receberá registros anteriores, não criar mecanismo de migração/reconciliação de títulos históricos inexistentes. Garantir que o schema inicial represente corretamente as modalidades CASH e PIX desde a primeira operação.
3. Implementar fechamento Pix Prêmio separado, idempotente por cambista e corte diário de 18h, apurando somente vendas confirmadas no período.
4. Calcular comissão de 20% sobre a base correta do Pix Prêmio, creditar uma única vez na carteira consolidada com `productCode=PIX_PREMIO` e manter o crédito bloqueado enquanto houver repasse pendente.
5. Cobrar integralmente o bruto das vendas em dinheiro, sem deduzir comissão; usar Mercado Pago para a cobrança Pix do repasse e permitir confirmação presencial integral pelo Administrador Geral.
6. Fazer a quitação liberar somente os créditos `PIX_PREMIO` vinculados àquela cobrança e bloquear/desbloquear somente o Pix Prêmio daquele cambista.
7. Acrescentar testes unitários e PostgreSQL para cortes, vendas CASH/PIX, idempotência, concorrência, reconciliação, baixa manual, carteira consolidada e isolamento entre produtos.

Não ativar o fluxo em produção sem os testes de ponta a ponta. Não existe cenário de classificação de títulos históricos: a base começa vazia e somente receberá operações novas.

## 11. Critérios de aceite

- Uma única aplicação APE no servidor hospeda os dois produtos.
- A maquininha oferece ambos os produtos e menus operacionais comuns.
- Um único login de cambista funciona nos dois produtos e em várias maquininhas.
- Todas as sessões refletem o mesmo estado da conta.
- O Administrador Geral cria cambistas e acompanha o financeiro.
- Fechamento, apuração, cobrança e lançamento da comissão ocorrem automaticamente às 18h, a cada 24 horas, por cambista/login, com a mesma rotina para os dois produtos.
- Comissão fica visível na carteira única e bloqueada para saque até a quitação da cobrança correspondente ao produto de origem.
- Pagamento Pix confirmado pelo servidor quita a cobrança, libera na carteira única os créditos já lançados vinculados àquela cobrança e desbloqueia automaticamente somente o produto correspondente.
- O cambista possui um único saldo disponível consolidado e realiza um único saque, sem separar valores por produto.
- Pagamento presencial exige somente confirmação manual do Administrador Geral; o restante é automático.
- A situação financeira e os bloqueios seguem uma regra comum da plataforma; a origem dos movimentos continua identificada por produto.
- Super Sena mantém o jogo online do jogador.
- APK e interfaces web são testados nos fluxos dos dois produtos.
- Na configuração provisória atual, Mercado Pago é o provedor de entrada para pagamentos de títulos e Asaas é o provedor de saída para todos os saques e transferências, incluindo prêmios e saque da carteira consolidada do cambista. A escolha é substituível e não constitui decisão definitiva de fornecedor.
- Como o banco será novo e não haverá carga de dados anteriores, código de produtos/mercadorias, resgates externos e fluxos financeiros revogados deve ser removido após verificar dependências internas; não manter caminhos de compatibilidade apenas para preservar registros que não serão migrados.

## 12. Limites e autorização

Este documento distingue requisitos aprovados de implementação efetivamente verificada. A auditoria de 29/12/2026 confirma a integração parcial descrita na seção 10; não considerar o fechamento diário do Pix Prêmio implementado até que código, migrations e testes sejam concluídos e aprovados pela CI. Não ativar pagamentos reais nem realizar deploy sem autorização operacional expressa.

## 13. Interface compacta do cambista e situação dos produtos

A área administrativa do cambista deve ser simples, compacta e predominantemente visual. Não apresentar textos explicativos longos nem painéis excessivamente detalhados. Os dois produtos devem caber, preferencialmente, em uma única tela, em blocos pequenos e separados.

### 13.1 Carteira no topo

- No topo da tela administrativa, apresentar a carteira digital única consolidada do cambista.
- Destacar o valor total **disponível para saque**, sem somar valores bloqueados.
- Disponibilizar o botão **Sacar via Pix** para solicitar um único saque consolidado, utilizando todo ou parte do saldo disponível conforme as regras de saque aprovadas.
- Abaixo ou em detalhe secundário, pode ser consultado o total bloqueado, sem confundi-lo com o saldo sacável.

### 13.2 Resumo separado por produto

Exibir Pix Prêmio e Super Sena na mesma tela, cada um em seu próprio bloco compacto. Em cada bloco mostrar apenas informações diretas:
- valor total das vendas do fechamento;
- comissão do cambista, com indicação clara de disponível ou bloqueada;
- valor integral que deve ser repassado à plataforma;
- estado da cobrança/fechamento;
- botão para gerar/exibir o QR Code Pix de pagamento quando houver cobrança pendente.

Os valores, percentuais, apurações, cobranças e obrigações continuam independentes por produto. A comissão mostrada enquanto bloqueada é informativa e não deve ser abatida do valor integral a repassar. Não consolidar as cobranças em um único QR Code.

### 13.3 Crédito da comissão após quitação

- A comissão é lançada uma única vez na carteira única no fechamento diário, conforme as regras do produto.
- Após confirmação efetiva, pelo servidor, do pagamento integral da cobrança daquele produto, liberar imediatamente o crédito de comissão já lançado e vinculado àquela cobrança.
- A quitação não gera um segundo crédito.
- A liberação aumenta o saldo disponível consolidado da carteira e passa a integrar o valor que pode ser sacado.
- A quitação de um produto libera somente os créditos vinculados à cobrança quitada e não altera a situação do outro produto.

### 13.4 Situação visível na tela principal da maquininha

A tela principal da maquininha/APK, antes de entrar no menu administrativo, deve apresentar a situação atual de cada produto ao lado ou junto ao respectivo acesso:
- produto regular: indicar visualmente que está **Liberado**;
- produto com cobrança pendente: destacar **Bloqueado para pagamento** e apresentar, já nessa tela, o botão para **Pagar e liberar** ou equivalente, que gera/exibe o QR Code da cobrança pendente daquele produto.

O cambista deve identificar imediatamente, ao abrir a maquininha, qual produto está liberado e qual está bloqueado, sem precisar entrar na administração. A mesma cobrança e ação de pagamento também devem estar disponíveis no bloco correspondente da tela administrativa.

A quitação confirmada pelo servidor atualiza a situação do produto em todas as maquininhas autenticadas com o mesmo login. A interface não substitui a validação obrigatória do bloqueio no backend.

### 13.5 Diretriz visual e limite desta especificação

- Priorizar números, rótulos curtos, estados visuais e botões de ação.
- Evitar explicações extensas, textos institucionais e informações que não sejam necessárias à decisão ou ação do cambista.
- A disposição, cores, ícones, imagens, espaçamentos e acabamento visual poderão ser personalizados posteriormente em editor visual. Essa personalização não altera as regras funcionais, financeiras, de autorização ou de bloqueio aqui definidas.
- Esta seção especifica conteúdo e comportamento mínimos; não fixa o desenho visual final nem declara a interface já implementada.
