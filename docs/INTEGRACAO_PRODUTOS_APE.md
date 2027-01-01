# Arquitetura de integração dos produtos APE

**Status:** documento de integração e lacunas operacionais. Não usar como prova de implementação integral; conferir cada item com o código e CI. As regras configuráveis de preço e tamanho do grupo estão descritas em `ARCHITECTURE.md` e `docs/DECISAO_PRECOS_E_GRUPO_CONFIGURAVEIS.md`.  
**Repositório oficial de trabalho:** uniarcombr-ui/APE  
**Branch documental:** feature/meu-vale-pix-desenvolvimento  
**Produtos:** Pix Prêmio e Super Sena

## 1. Objetivo

Integrar Pix Prêmio e Super Sena como dois produtos de uma única plataforma APE. **A única diferença entre eles está nas regras próprias do produto: emissão/numeração, modalidade de sorteio e cálculo/distribuição dos prêmios.** Todo o restante é infraestrutura e regra comum: pagamentos de títulos, resgate de prêmios, transferências, carteira e comissões dos vendedores, fechamento financeiro, cobranças, bloqueios, administração, autenticação, segurança, auditoria, conciliação e integrações. Não criar implementações paralelas nem regras financeiras diferentes por produto quando a regra comum já atende aos dois. Cada lançamento pode manter `productCode` como identificação de origem e relatório, sem duplicar serviços, carteiras ou fluxos.

Os documentos funcionais que definem cada produto são:
- docs/PIX_PREMIO.md
- docs/SUPER_SENA.md

Em caso de conflito sobre regras próprias do produto, prevalece seu documento funcional atualizado. As regras comuns de acesso, vendedor e operação financeira deste documento aplicam-se aos dois.

## 2. Maquininha/APK como acesso operacional único

- A maquininha/APK é o acesso operacional único do vendedor aos dois produtos.
- A página principal do aplicativo apresenta Pix Prêmio e Super Sena, cada um com sua interface de operação/jogo.
- O aplicativo contém menu do Vendedor e, conforme perfil e permissões, menu de Administração.
- O APK existente deve ser auditado e adaptado para os dois produtos, incluindo autenticação, emissão, consulta, impressão, resgate e menu financeiro pertinente.
- As interfaces web também devem ser adaptadas à estrutura unificada.
- O Super Sena continua oferecendo jogo online pelo jogador, utilizando/adaptando a área de jogador existente. A maquininha unificada não elimina o canal online.

## 3. Identidade e cadastro do Vendedor

- Somente o Administrador Geral cria a conta do Vendedor.
- Cada Vendedor possui uma única conta/login para operar os dois produtos da APE.
- O Vendedor pode autenticar-se simultaneamente em quantas maquininhas forem necessárias. Não há limite de dispositivos nem cadastro, associação, pareamento ou identidade administrativa de maquininha.
- A conta, as permissões, as vendas, os fechamentos, as cobranças, a comissão e a carteira pertencem ao usuário Vendedor, nunca ao aparelho.
- Qualquer maquininha autenticada com o login do Vendedor pode realizar vendas normalmente e acessar o menu administrativo/financeiro daquele mesmo Vendedor.
- O menu administrativo disponível na maquininha é a área do próprio Vendedor: permite acompanhar seus dados financeiros e operacionais. Não existe área de loja, administrador de loja ou estrutura intermediária.
- O Administrador Geral mantém a administração global e o controle das contas dos Vendedores.
- Não existe entidade operacional ou cadastral de loja/estabelecimento/unidade na arquitetura APE. Não criar nem exigir `storeId`, vínculo com loja ou cadastro de loja para autenticação, venda, fechamento, comissão, cobrança ou carteira.

## 4. Menu comum do Vendedor

O menu comum deverá oferecer, conforme permissões:
- consulta de movimentos operacionais e financeiros;
- demonstrativo e histórico de caixa/fechamento;
- comissão acumulada de todos os produtos, com identificação da origem de cada lançamento;
- uma única carteira digital consolidada por vendedor, exibindo o total disponível e o total bloqueado;
- uma única solicitação de saque via Pix sobre o saldo disponível acumulado de todos os produtos;
- consulta e pagamento das cobranças de repasse geradas pela plataforma, via QR Code;
- consulta e registro de despesas nos fluxos autorizados.

A interface, a carteira e as regras de comissão do vendedor são comuns aos dois produtos. A comissão do vendedor é de 20% em ambos. O `productCode` identifica a origem dos lançamentos e permite relatórios, mas não justifica criar carteiras, rotinas de comissão ou fluxos de saque distintos. Regras de distribuição do prêmio podem variar somente quando fizerem parte da modalidade de premiação própria do produto.

## 5. Fechamento único do vendedor

- Existe **um único fechamento financeiro diário por vendedor/login**, a cada 24 horas, às **18h**, no horário de Brasília (`America/Sao_Paulo`). O fechamento consolida as vendas dos dois produtos no mesmo período.
- O fechamento não é por maquininha, produto, loja, grupo ou rodada. A origem de cada venda e lançamento permanece identificada por `productCode` para consulta e auditoria, mas não cria fechamentos financeiros paralelos.
- A apuração soma as vendas confirmadas dos dois produtos, separando somente os totais necessários por modalidade (`PIX` e `CASH`) e por produto para relatórios. A comissão do vendedor é **20%** sobre a arrecadação bruta elegível consolidada dos dois produtos.
- O valor recebido em dinheiro pelo vendedor deve ser repassado integralmente à APE; a cobrança corresponde ao total bruto de vendas `CASH` do período, sem desconto da comissão.
- A comissão de 20% é lançada uma única vez na carteira consolidada do vendedor, no fechamento. O crédito fica bloqueado até a quitação integral da cobrança daquele fechamento.
- O sistema gera **uma única cobrança de repasse por vendedor e por fechamento**, com valor exato, identificador único e QR Code. Não criar cobrança, worker, serviço ou regra de fechamento separada por produto.
- O fechamento, a cobrança e o lançamento da comissão devem ser transacionais, idempotentes, concorrentes de forma segura e recuperáveis após indisponibilidade/reinicialização.

## 6. Quitação e desbloqueio únicos

- O vendedor quita a cobrança integral do fechamento por Pix, usando o fluxo de entrada atualmente integrado ao Mercado Pago, ou por recebimento presencial em dinheiro confirmado pelo Administrador Geral.
- A confirmação Pix exige webhook validado e/ou consulta canônica ao provedor, conferência de referência, valor e moeda e reconciliação. QR Code exibido ou gerado não confirma pagamento.
- A confirmação presencial exige registro do valor integral, vendedor, fechamento, administrador responsável, data/hora e referência/observação quando aplicável. Não permitir baixa parcial.
- As duas modalidades convergem para uma única rotina central de quitação. Após confirmação efetiva, o servidor marca o fechamento como quitado, libera a comissão já lançada e remove o bloqueio financeiro do vendedor para **os dois produtos**.
- O bloqueio é por vendedor/login e afeta a emissão de novos títulos nos dois produtos até a quitação. Não há bloqueio, fechamento ou liberação financeira separado por produto.
- Repetições, concorrência, timeout ou reprocessamento não podem duplicar cobrança, quitação, comissão ou desbloqueio.

## 7. Carteira consolidada e saque

- Cada vendedor possui uma única carteira digital para os dois produtos e uma única solicitação de saque via Pix.
- A carteira soma as comissões disponíveis dos dois produtos; valores bloqueados não integram o saldo sacável.
- A comissão é de 20% nos dois produtos. Cada lançamento conserva a origem do produto e do fechamento apenas para rastreabilidade, sem criar carteiras ou saques separados.
- Todo saque da carteira é uma transferência de saída processada atualmente pelo Asaas. A futura substituição dos provedores deve ocorrer por adaptador, sem alterar o caso de uso da carteira.
- **Todo saque é obrigatoriamente total:** a solicitação transfere todo o saldo disponível/sacável da carteira do titular naquele momento. Não existe saque parcial nem campo para escolher valor. Valores bloqueados ou ainda não disponíveis ficam fora do saque. A regra vale para Jogador e Vendedor; a carteira do Vendedor continua consolidada entre os produtos.
- O saque deve ser transacional, idempotente e conciliado com a confirmação canônica da transferência.

### 7.1 Taxas sobre o resgate de prêmios

- Regra financeira comum e obrigatória para **Pix Prêmio e Super Sena**: sobre **todo prêmio individual**, independentemente do valor bruto, incidem **5% de taxa administrativa** e **5% de taxa de transações bancárias**, totalizando **10% de descontos**. Não existe limite mínimo, faixa de isenção ou teto de valor para a incidência. A regra anterior que condicionava as taxas a prêmios de R$ 1.000,00 ou mais está revogada.
- O cálculo é feito separadamente sobre o valor bruto de cada prêmio individual: taxa administrativa = 5%; taxa de transações bancárias = 5%; total de descontos = 10%; valor líquido do ganhador = 90% do bruto. Os valores são calculados pelo servidor em centavos inteiros, com arredondamento definido no cálculo canônico. Exemplo: prêmio bruto de R$ 5,00 gera R$ 0,25 de taxa administrativa, R$ 0,25 de taxa bancária e R$ 4,50 líquidos.
- Cada ganhador recebe um único prêmio elegível para esse cálculo. No Super Sena, embora o acerto da categoria de maior precisão também corresponda aos algarismos das categorias inferiores, a plataforma paga exclusivamente a categoria de maior precisão; portanto, existe apenas um valor bruto de prêmio e as taxas são aplicadas uma única vez a esse valor. Se vários ganhadores tiverem prêmios no mesmo recibo/lote, as taxas são calculadas separadamente para cada ganhador. O total do lote é apenas a soma dos valores já calculados individualmente; não se distribui taxa de um ganhador para outro.
- A regra vale igualmente para **todos os ganhadores**, incluindo o título físico ao portador resgatado via QR Code e o Jogador cadastrado que recebe prêmio de participação digital na plataforma. Não há exceção por canal, produto, tipo de titularidade ou valor.
- Antes de confirmar o resgate Pix de título físico, a tela pública aberta pela leitura do QR Code apresenta: **valor bruto**, **taxa administrativa (5%)**, **taxa de transações bancárias (5%)**, **total de descontos (10%)** e **valor líquido a receber (90%)**. A interface apenas apresenta os valores calculados e retornados pelo servidor.
- Para participação digital de Jogador, o servidor calcula as mesmas taxas individualmente na apuração e credita automaticamente na carteira do Jogador somente o **valor líquido (90%)**. O recibo/consulta do Jogador deve apresentar o valor bruto, cada taxa, total de descontos e líquido creditado, mesmo que o crédito ocorra automaticamente sem solicitação de chave Pix.
- O valor líquido é o valor enviado na transferência Pix do título físico ou o valor lançado como crédito de prêmio na carteira do Jogador digital. O servidor persiste a versão da regra e os valores bruto, taxas e líquido em um snapshot imutável associado a cada prêmio/ganhador, impedindo divergência entre demonstrativo, crédito, solicitação e transferência.
- As taxas não alteram a distribuição comercial de 50%/30%/20% do Pix Prêmio, a comissão de 20% do Vendedor ou as regras de cálculo do prêmio bruto do Super Sena. São descontadas somente do prêmio individual do ganhador.
- Não aplicar novamente essas taxas ao saque da carteira do Jogador ou do Vendedor: o prêmio do Jogador já entra líquido na carteira; saques posteriores apenas transferem o saldo disponível. A comissão do Vendedor não é prêmio e não sofre essas taxas.

## 8. Provedores financeiros — configuração provisória e arquitetura substituível


- **Configuração provisória — entrada:** Mercado Pago para pagamentos/compra de títulos dos dois produtos. **Configuração provisória — saída:** Asaas para todos os saques e transferências para fora da APE. Esta divisão é temporária e permanece válida até que seja escolhido um único provedor que atenda adequadamente aos dois fluxos. Toda compra de Título de Capitalização, Pix Prêmio ou Super Sena, paga via Pix, usa a API do Mercado Pago. O backend cria a cobrança e somente confirma a compra/emite ou aloca o título após confirmação efetiva, validada e idempotente do pagamento. A venda recebida em dinheiro pelo vendedor continua registrada como modalidade CASH, não como transferência de saída.
- **Objetivo futuro:** substituir os dois provedores por um único provedor, caso seja encontrado um que atenda aos requisitos de recebimento e de saída. Essa substituição dependerá de decisão expressa e não deve ser presumida nem iniciada automaticamente. Todas as transferências de saída são executadas pelas APIs do Asaas, sem exceção, incluindo o pagamento de prêmios Pix do Pix Prêmio e do Super Sena e o saque via Pix da carteira digital consolidada do vendedor.
- **Resgate de prêmio:** todo prêmio dos dois produtos é pago exclusivamente por transferência Pix ao ganhador, dentro da plataforma APE. O ganhador lê o QR Code do Título de Capitalização, informa sua chave Pix e solicita o resgate; o backend valida título, resultado, elegibilidade, prazo, valor e chave, registra a solicitação de forma transacional/idempotente e só conclui o pagamento após confirmação canônica do Asaas.
- **Saque da carteira do vendedor:** a carteira é única e consolidada entre os produtos; toda solicitação de saque usa a API do Asaas e somente pode utilizar o saldo disponível, excluindo valores bloqueados.
- Não existe prêmio em dinheiro físico, mercadoria, retirada presencial, entrega externa ou pagamento direto por vendedor/loja. CASH refere-se somente à modalidade de venda em dinheiro recebida pelo vendedor, nunca à modalidade de pagamento de prêmio.
- **Dois mecanismos, um resultado interno:** webhook e consulta periódica são mecanismos independentes de detecção; nenhum deles é, por si só, a confirmação financeira. Ambos devem obter/validar o estado canônico no provedor e convergir para o mesmo caso de uso interno, com transição de estado condicional, idempotência, registro financeiro e auditoria. Repetições, notificações fora de ordem e concorrência entre os dois mecanismos não podem duplicar emissão, crédito, reserva ou pagamento.
- **Pagamentos Mercado Pago:** o webhook e a reconciliação periódica devem convergir para `confirmPixPayment` para aprovação e `cancelPendingPixPurchase` para estado terminal negativo. A reconciliação consulta a ordem canônica e confere ID, referência externa, moeda, valor total e modalidade Pix antes de alterar o estado. Uma aprovação tardia sem título/rodada elegível permanece como incidente de conciliação; não emite título retroativamente.
- **Transferências Asaas:** webhook e consulta periódica devem convergir para o mesmo processador canônico de transferência. A consulta periódica apenas recupera/consulta transferências já solicitadas e nunca cria ou reenvia uma transferência. A conclusão exige estado canônico de sucesso e conferência do ID, referência, valor e chave Pix de destino. Saque de carteira e resgate de prêmio devem manter a mesma disciplina de confirmação.
- **Cobranças Asaas de repasse:** são uma operação de entrada distinta das compras de títulos e das transferências de saída. Webhook e polling também devem compartilhar um único caso de uso de quitação da cobrança, sem duplicar liberação de comissão ou desbloqueio do vendedor.
- **Falha de consulta ou divergência:** manter a operação pendente/ambígua e tentar reconciliar novamente; nunca presumir sucesso, escolher arbitrariamente entre múltiplas correspondências ou criar uma nova transferência para resolver um timeout.
- **Diretriz arquitetural:** manter os provedores atrás de adaptadores/contratos de integração separados por capacidade (recebimento e transferência de saída). As regras de negócio, compras, prêmios e carteira não devem depender diretamente de SDKs, nomes de provedores, formatos de webhook ou identificadores específicos do Mercado Pago/Asaas. Preservar referências externas, idempotência, webhooks e reconciliação por operação. Não compartilhar cobrança de compra com transferência de prêmio. A arquitetura deve permitir trocar os adaptadores ou apontar ambos os fluxos para um único provedor futuramente, sem reescrever os domínios financeiros.
- Não ativar pagamentos ou transferências reais em produção, não alterar credenciais e não realizar deploy sem autorização operacional expressa.

- **Regra transversal obrigatória de premiação:** os únicos prêmios disponíveis na APE são prêmios pagos via Pix. Todo resgate acontece exclusivamente pela plataforma, mediante leitura do QR Code do Título de Capitalização e informação da chave Pix pelo ganhador. Nenhum operador, vendedor ou loja pode entregar, pagar ou liquidar prêmio por fora da plataforma.

## 9. Fronteiras de domínio, nomenclatura e dados

- A nomenclatura comercial oficial é **Pix Prêmio** e **Super Sena**.
- Os dois produtos emitem **Títulos de Capitalização**. Não usar “cupom”, “bilhete”, “aposta” ou “comprovante” para nomear o documento entregue ao participante.
- O Título de Capitalização do Pix Prêmio exibe **Nº DO GRUPO** e **Nº DA SORTE**. O Título de Capitalização do Super Sena exibe somente **Nº DA SORTE**, com seis algarismos.
- APE — Assessoria de Promoção e Eventos é a mantenedora e aparece no rodapé, não como nome principal do produto.

- Pix Prêmio usa grupo global e realiza um sorteio por grupo, com somente um ganhador. O grupo é sorteado automaticamente ao completar a capacidade `batchSize` gravada no grupo.
- Super Sena usa números da sorte de seis algarismos e sorteios numéricos que podem contemplar vários ganhadores no mesmo sorteio, nas categorias dezena, centena, milhar, quina e sena. A frequência e os critérios do sorteio pertencem à regra específica do produto.
- Fechamento financeiro e sorteios são processos independentes: não compartilhar gatilhos, estados de conclusão ou dependências. O fechamento de caixa não fecha nem altera grupos ou rodadas.
- Identidade e acesso podem ser compartilhados, mas operações e permissões são contextualizadas por produto.
- Os registros operacionais e resultados identificam o produto de origem, mas os serviços de pagamento, resgate, comissão, fechamento, cobrança e saque são comuns. Cada vendedor possui uma única carteira e um único fluxo de saque consolidado.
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
- A confirmação Pix Prêmio não cria `CashierCommission` nem `LedgerEntry`; isso evita duplicar o rateio na confirmação, mas não existe serviço posterior que agregue os 20% do vendedor no fechamento das 18h.
- Não existe fechamento Pix Prêmio, `CashierRemittanceCharge` com `productCode=PIX_PREMIO`, reconciliação de cobrança, liberação de comissão ou filtro de cobrança no menu do vendedor/admin para essa modalidade.
- Portanto, não está implementado o bloqueio/desbloqueio independente do Pix Prêmio por quitação diária do repasse. A carteira única, por si só, não supre esse fluxo.

### 10.3 Correção necessária antes de ativação

1. Unificar a origem de toda venda em uma compra canônica (`Purchase`) para Pix Prêmio e Super Sena, com produto, modalidade de pagamento, valor, vendedor, estado e vínculo ao título/participação. Não manter emissão paralela fora do fluxo de compra.
2. Fazer o fechamento diário consolidar as vendas dos dois produtos em um único fechamento por vendedor, com comissão de 20% sobre a base elegível total, uma única cobrança do valor bruto CASH e um único bloqueio financeiro por login.
3. Integrar os dois produtos ao mesmo serviço de comissão e à mesma carteira consolidada. `productCode` permanece apenas como origem para relatório e auditoria, não como chave para duplicar rotinas financeiras.
4. Unificar a confirmação de pagamento de títulos e a confirmação da cobrança de repasse no fluxo de entrada atual; unificar resgate de prêmios e saque da carteira no fluxo de transferência de saída.
5. Remover caminhos legados de emissão, resgate, pagamento manual de prêmio, carteira/fechamento por produto e compatibilidade com entidades de sistemas anteriores quando não forem necessários às regras atuais. Como o banco será novo e vazio, não criar migrações de dados históricos nem manter código exclusivamente para preservá-los.
6. Cobrir com testes unitários e PostgreSQL os dois produtos no mesmo fechamento, comissão de 20%, vendas PIX/CASH, idempotência, concorrência, cobrança única, desbloqueio comum, carteira consolidada, resgate de múltiplos ganhadores e isolamento das regras de sorteio.

## 11. Critérios de aceite

- Uma única aplicação APE no servidor hospeda os dois produtos.
- A maquininha oferece ambos os produtos e menus operacionais comuns.
- Um único login de vendedor funciona nos dois produtos e em várias maquininhas.
- Todas as sessões refletem o mesmo estado da conta.
- O Administrador Geral cria vendedores e acompanha o financeiro.
- Fechamento, apuração, cobrança e lançamento da comissão ocorrem automaticamente às 18h, a cada 24 horas, por vendedor/login, com a mesma rotina para os dois produtos.
- Comissão de 20% dos dois produtos fica visível na carteira única e bloqueada para saque até a quitação da cobrança única do fechamento do vendedor.
- Pagamento Pix confirmado pelo servidor quita a cobrança única, libera os créditos já lançados e desbloqueia os dois produtos para aquele vendedor.
- O vendedor possui um único saldo disponível consolidado e realiza um único saque, sem separar valores por produto.
- Pagamento presencial exige somente confirmação manual do Administrador Geral; o restante é automático.
- A situação financeira e os bloqueios seguem uma única regra comum para os dois produtos; a origem dos movimentos é mantida apenas para relatório e auditoria.
- Super Sena mantém o jogo online do jogador.
- APK e interfaces web são testados nos fluxos dos dois produtos.
- Na configuração provisória atual, Mercado Pago é o provedor de entrada para pagamentos de títulos e Asaas é o provedor de saída para todos os saques e transferências, incluindo prêmios e saque da carteira consolidada do vendedor. A escolha é substituível e não constitui decisão definitiva de fornecedor.
- Como o banco será novo e não haverá carga de dados anteriores, código de produtos/mercadorias, resgates externos e fluxos financeiros revogados deve ser removido após verificar dependências internas; não manter caminhos de compatibilidade apenas para preservar registros que não serão migrados.

## 12. Limites e autorização

Este documento distingue requisitos aprovados de implementação efetivamente verificada. A auditoria de 29/12/2026 confirma a integração parcial descrita na seção 10; não considerar o fechamento diário do Pix Prêmio implementado até que código, migrations e testes sejam concluídos e aprovados pela CI. Não ativar pagamentos reais nem realizar deploy sem autorização operacional expressa.

## 13. Interface compacta do vendedor e situação dos produtos

A área administrativa do vendedor deve ser simples, compacta e predominantemente visual. Não apresentar textos explicativos longos nem painéis excessivamente detalhados. Os dois produtos devem caber, preferencialmente, em uma única tela, em blocos pequenos e separados.

### 13.1 Carteira no topo

- No topo da tela administrativa, apresentar a carteira digital única consolidada do vendedor.
- Destacar o valor total **disponível para saque**, sem somar valores bloqueados.
- Disponibilizar o botão **Sacar via Pix** para solicitar um único saque consolidado, utilizando todo ou parte do saldo disponível conforme as regras de saque aprovadas.
- Abaixo ou em detalhe secundário, pode ser consultado o total bloqueado, sem confundi-lo com o saldo sacável.

### 13.2 Resumo de vendas dos produtos

A tela pode mostrar Pix Prêmio e Super Sena em blocos visuais separados para o vendedor acompanhar suas vendas. Essa separação é somente informativa: comissão, fechamento, cobrança, bloqueio, carteira e saque são consolidados em um único fluxo por vendedor.

### 13.3 Fechamento e cobrança únicos

- Exibir um único total consolidado do fechamento, incluindo vendas dos dois produtos, com detalhamento por produto apenas quando necessário.
- Exibir comissão total de 20%, valor bruto CASH a repassar e estado da única cobrança do período.
- Disponibilizar um único QR Code de cobrança para o fechamento do vendedor. Não gerar cobranças ou ações de pagamento separadas por produto.
- Após a quitação integral, liberar a comissão consolidada e os dois produtos para aquele login.

### 13.4 Situação visível na tela principal da maquininha

A tela principal pode identificar visualmente os dois produtos, mas o estado de bloqueio financeiro é único por vendedor/login. Se a cobrança consolidada estiver pendente, ambos os produtos ficam bloqueados para novas emissões e a tela oferece uma única ação **Pagar e liberar**. Após confirmação do servidor, os dois acessos são liberados em todas as maquininhas vinculadas ao login.

### 13.5 Diretriz visual e limite desta especificação

- Priorizar números, rótulos curtos, estados visuais e botões de ação.
- Evitar explicações extensas, textos institucionais e informações que não sejam necessárias à decisão ou ação do vendedor.
- A disposição, cores, ícones, imagens, espaçamentos e acabamento visual poderão ser personalizados posteriormente em editor visual. Essa personalização não altera as regras funcionais, financeiras, de autorização ou de bloqueio aqui definidas.
- Esta seção especifica conteúdo e comportamento mínimos; não fixa o desenho visual final nem declara a interface já implementada.

## 14. Decisões consolidadas de carteira, premiação e saques (01/01/2027)

Esta seção registra as decisões aprovadas para os fluxos financeiros comuns. Em caso de divergência com descrições históricas ou auditorias anteriores deste arquivo, prevalece esta seção, sem apagar o histórico. A regra funcional aprovada e o estado efetivamente implementado devem ser distinguidos.

### 14.1 Dois tipos de titularidade de prêmio

1. **Participação digital de Jogador cadastrado:** quando a compra/participação está vinculada a Purchase.playerId, a apuração válida credita automaticamente o prêmio na carteira digital do próprio Jogador. O Jogador não precisa apresentar título físico, iniciar resgate de prêmio ou informar chave Pix para receber o crédito interno. A chave Pix só é necessária quando ele solicitar transferência do saldo para fora da plataforma.
2. **Título físico ao portador, vendido pelo Vendedor:** o título é ao portador. A pessoa que apresenta legitimamente o título e seu QR Code é a elegível ao resgate; não se exige que seja a pessoa que realizou a compra nem que exista playerId. A compra continua vinculada ao Vendedor e à origem da venda para rastreabilidade, comissão e auditoria. O prêmio físico não é creditado na carteira do comprador nem na carteira do Vendedor.
3. A origem/modalidade deve ser identificada explicitamente no domínio: participação digital vinculada ao Jogador versus título físico ao portador. Não inferir titularidade somente de Purchase.playerId ou storeId quando a origem não estiver inequivocamente modelada.
4. Títulos físicos continuam sujeitos à validação do título/QR único, estado de prêmio, prazo de resgate de até sete dias, proteção contra duplicidade e confirmação canônica da transferência Asaas. Não permitir dupla liquidação por carteira e resgate físico.

### 14.2 Carteiras separadas

- **Carteira do Jogador:** recebe créditos de prêmios de participações digitais e outros créditos próprios do Jogador. Seu ledger e saldo pertencem exclusivamente ao userId do Jogador. Quando solicitar saque, o Jogador saca obrigatoriamente todo o saldo disponível/elegível da carteira; não pode escolher valor parcial. O saque é uma saída separada do crédito de prêmio.
- **Carteira do Vendedor:** recebe comissões elegíveis dos produtos. É uma única carteira consolidada por usuário, somando as comissões de Pix Prêmio, Super Sena e produtos futuros. A origem por produto permanece em productCode para auditoria e relatórios; não criar carteiras nem saques por produto.
- Nunca misturar saldo, finalidade, permissões ou lançamentos de prêmio de Jogador com comissão de Vendedor. Reutilizar infraestrutura técnica não significa compartilhar a titularidade financeira.
- O saldo disponível é calculado pelo ledger, considerando availableAt; reservas reduzem imediatamente o saldo sacável. WITHDRAWAL_PAID é registro de conclusão de valor já reservado e não pode debitar o mesmo valor uma segunda vez. Falha definitiva gera WITHDRAWAL_RELEASE idempotente; ajuste manual deve ser compensatório e auditável.

### 14.3 Chaves Pix

- **Vendedor:** chave Pix é cadastrada pelo Administrador Geral no cadastro/perfil do Vendedor. O Vendedor não informa nem altera a chave no fluxo de saque da maquininha. A interface apresenta somente a chave mascarada.
- **Jogador:** o próprio Jogador cadastra/atualiza sua chave Pix na área autenticada. A chave é usada para transferir saldo da carteira para fora da plataforma, não para habilitar o crédito automático de prêmio.
- As chaves são armazenadas criptografadas em repouso com AES-256-GCM e segredo de ambiente STORE_PIX_KEY_ENCRYPTION_KEY. A interface e auditoria exibem apenas chave mascarada e tipo; nunca registrar chave em texto puro em logs, eventos ou metadados.
- Antes de efetivar uma transferência, validar a chave descriptografada contra o destino informado/retornado pelo Asaas, além de conferir usuário, valor, referência externa e estado.

### 14.4 Serviço e ciclo de vida comum de saque

- O serviço de domínio é comum a PLAYER e CASHIER, mas valida papel, titular, chave Pix e carteira separadamente. A rota de carteira do Vendedor permanece restrita ao papel CASHIER; a rota do Jogador permanece restrita ao papel PLAYER.
- **Valor obrigatório:** toda solicitação reserva e transfere a totalidade do saldo disponível do titular no instante da reserva. Não aceitar `amount` parcial nem permitir que o cliente escolha um valor. O valor deve ser calculado no servidor a partir do ledger, excluindo valores bloqueados e reservas existentes.
- Saques são automáticos, sem aprovação manual ordinária. A intervenção administrativa é excepcional para incidentes que não possam ser resolvidos por reconciliação segura.
- A solicitação e reserva devem ser serializáveis, protegidas por bloqueio/controle de concorrência e idempotência. Uma solicitação ativa impede uma segunda reserva simultânea para o mesmo titular.
- A sequência é: validar titular e saldo elegível; criar Withdrawal e WITHDRAWAL_RESERVE na mesma transação; chamar Asaas fora da transação; vincular a transferência pela referência externa; autorizar e consultar estado canônico; concluir por webhook/reconciliação.
- DONE/estado canônico equivalente confirma PAID uma única vez e registra WITHDRAWAL_PAID de valor zero. FAILED ou CANCELLED canônico libera o saldo uma única vez por WITHDRAWAL_RELEASE. Eventos repetidos ou fora de ordem não podem reabrir nem reverter estado terminal.
- Timeout ou resposta ambígua não prova falha. Manter reserva, procurar transferência pela referência externa e reconciliar antes de liberar ou iniciar outra transferência. Não criar uma segunda transferência para a mesma solicitação.
- **Regra aprovada para Jogador e Vendedor:** o saque é sempre total, pelo saldo disponível integral no momento da reserva. Não existe saque parcial. A implementação do serviço compartilhado que reserva todo o saldo disponível está alinhada com esta regra; ainda devem ser validados os testes de concorrência, idempotência, webhook e reconciliação.

### 14.5 Insuficiência de saldo da plataforma e Zabbix

- Distinguir insuficiência de saldo na carteira do titular de insuficiência de saldo na conta da plataforma no Asaas. São situações diferentes e devem ter respostas, auditoria e tratamento diferentes.
- Somente recusa definitiva e reconhecida do Asaas por saldo da plataforma insuficiente pode encerrar a tentativa, devolver a reserva, notificar o titular e definir withdrawalBlockedUntil por uma hora. O bloqueio é individual, aplicado no backend, e expira automaticamente pelo relógio do servidor.
- Resultado ambíguo, timeout ou indisponibilidade do Asaas não pode acionar o bloqueio de uma hora nem devolver saldo antes de reconciliação canônica.
- Após a decisão transacional de insuficiência, enviar evento de alerta ao Zabbix por hook configurado no ambiente (ZABBIX_WEBHOOK_URL, token opcional ZABBIX_WEBHOOK_TOKEN). O alerta é observabilidade, não fonte de verdade financeira; falha do Zabbix não pode impedir a devolução, o desbloqueio futuro ou a auditoria.
- Validar em sandbox/conta de teste os códigos e mensagens reais do Asaas antes de considerar completo o classificador de insuficiência.

### 14.6 Notificações e auditoria

- O Jogador e o Vendedor recebem notificações autenticadas na plataforma para crédito de prêmio, saque confirmado, saque recusado/devolvido e bloqueio temporário por insuficiência de saldo da plataforma.
- Notificações são persistentes, vinculadas ao usuário, possuem chave de idempotência e podem ser marcadas como lidas. Não incluir chave Pix em texto puro.
- Eventos financeiros devem manter trilha de auditoria, referências do provedor, estado anterior/novo, valor, ator quando aplicável e motivo. A notificação não substitui ledger, histórico de saque ou auditoria.

### 14.7 Provedores, limites e não autorização operacional

- Mercado Pago permanece como provedor de entrada para pagamentos de títulos. Asaas permanece como provedor de saída para prêmios físicos e saques de Jogadores e Vendedores. Os adaptadores devem permitir futura substituição por provedor único sem acoplar regras de negócio ao SDK.
- APE é uma única aplicação/servidor; os produtos não devem possuir implementações duplicadas de carteira, transferência, webhook, conciliação ou administração.
- O título físico ao portador não deve ser tratado como prêmio de carteira digital do comprador. O crédito automático digital não substitui nem modifica o fluxo de título físico.
- Nenhuma decisão desta seção autoriza pagamentos reais, alteração de credenciais, migração em produção, merge, deploy ou empacotamento do APK. Essas ações dependem de autorização operacional expressa e auditoria concluída.


### 14.8 Cadastro administrativo do Vendedor e chave Pix (01/01/2027)

- O Administrador Geral cria diretamente a conta do Vendedor com papel operacional `CASHIER`, registrando nome, usuário/login, senha inicial, WhatsApp e chave Pix de destino.
- Não existe cadastro de loja, seleção de loja, vínculo `storeId`, perfil STORE_ADMIN ou qualquer entidade intermediária. A conta do Vendedor é autônoma e pertence ao usuário.
- A conta deve exigir troca de senha no primeiro acesso.
- A chave Pix é validada pelo tipo, criptografada antes de persistir e exibida somente de forma mascarada. O Vendedor não envia nem escolhe chave no momento do saque.
- O Administrador Geral pode consultar a lista de Vendedores e alterar a chave Pix por ação autenticada separada, com trilha de auditoria.
- O mesmo login do Vendedor pode ser utilizado simultaneamente em várias maquininhas. Todas as sessões compartilham a identidade e os mesmos dados financeiros e operacionais do usuário.
- Em cada maquininha autenticada, o Vendedor pode vender normalmente e abrir seu menu administrativo para consultar a própria movimentação, comissão, cobranças e carteira. Nenhum desses dados pertence à maquininha.
- A criação, autenticação e operação não dependem de loja, estabelecimento, unidade ou cadastro de dispositivo.

