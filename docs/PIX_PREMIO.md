# Especificação funcional — Pix Prêmio

**Status:** documento de trabalho atualizado com as decisões comerciais e operacionais informadas em 27/12/2026.  
**Produto:** Pix Prêmio. **Mantenedora da plataforma:** APE — Assessoria de Promoção e Eventos.  
**Documento original preservado:** `docs/originais/MEU_VALE_PIX.md`.  
**Referência de processo financeiro e de caixa:** `docs/SUPER_SENA.md`, especialmente as seções 7, 8 e 9.  
**Escopo:** esta especificação substitui, no Pix Prêmio, regras anteriores incompatíveis com as decisões abaixo. Não altera o Super Sena.

> Este documento registra regras funcionais aprovadas e separa explicitamente os pontos financeiros/técnicos ainda não definidos. Não presumir provedor, estrutura de liquidação, taxas bancárias ou integração financeira que não tenham sido aprovados.

## 1. Objetivo e natureza do produto

- O Pix Prêmio é um produto da plataforma APE em que o participante adquire um **Título de Capitalização**, no valor fixo de **R$ 5,00**.
- A denominação operacional e impressa é **Título de Capitalização**. Não utilizar “cupom” para nomear o título emitido ao participante.
- O título participa de um grupo global. Quando o grupo é completado e fechado, ocorre o sorteio do grupo.
- O prêmio é em dinheiro e seu recebimento ocorre por Pix, iniciado pelo ganhador mediante leitura do QR Code do título e informação de sua chave Pix, conforme o fluxo de resgate já existente.
- O modelo de participação econômica do Pix Prêmio possui três partes: **ganhador, plataforma e cambista**.
- O documento original em `docs/originais/MEU_VALE_PIX.md` deve permanecer intacto. Este documento é a especificação de trabalho.

## 2. Participações e distribuição do valor

Cada título confirmado tem preço fixo de R$ 5,00. A distribuição econômica aprovada é:

| Destinação | Percentual | Valor de referência por título |
|---|---:|---:|
| Fundo destinado ao ganhador/prêmio | 50% | R$ 2,50 |
| Plataforma APE | 30% | R$ 1,50 |
| Cambista | 20% | R$ 1,00 |
| **Total** | **100%** | **R$ 5,00** |

- Os percentuais são próprios do Pix Prêmio.
- Não aplicar ao Pix Prêmio a regra do Super Sena, que possui somente comissão de 20% para o cambista e não utiliza a divisão 50%/30%/20%.
- O valor de R$ 2,50 por título é destinado ao fundo de premiação. Como cada grupo completo tem 200 títulos e um único ganhador, o prêmio bruto do grupo completo corresponde a R$ 500,00 (50% de R$ 1.000,00).
- O ganhador tem até **7 dias corridos contados da publicação do resultado** para solicitar o resgate do prêmio, conforme o prazo geral adotado na plataforma. Após esse prazo, se o prêmio não for resgatado, o crédito expirado fica destinado à plataforma APE.
- Todos os cálculos monetários devem utilizar centavos inteiros.
- Cada título deve preservar um snapshot imutável do preço e da distribuição percentual vigentes no momento da emissão. Alterações futuras não recalculam títulos já emitidos.

## 3. Grupo global e sorteio

- Existe **uma única fila global** de títulos do Pix Prêmio, alimentada por todas as lojas/cambistas habilitados.
- Existe somente **um grupo global em formação por vez** para o Pix Prêmio.
- Cada grupo contém exatamente **200 títulos confirmados**, correspondentes a **200 números da sorte distintos**.
- O valor de cada título é R$ 5,00; portanto, a meta de arrecadação bruta de vendas confirmadas por grupo é R$ 1.000,00.
- O grupo é completado exclusivamente por títulos cuja emissão tenha sido confirmada conforme as regras de pagamento da seção 4.
- Cada um dos 200 títulos do grupo recebe um número da sorte exclusivo dentro daquele grupo. Não pode haver número repetido no mesmo grupo.
- Ao completar 200 títulos/números distintos, o grupo é fechado e o servidor realiza automaticamente **um único sorteio**, selecionando aleatoriamente um dos 200 números da sorte válidos daquele grupo. O resultado gera **um único ganhador** por grupo. O sorteio ocorre no fechamento do grupo, não por agenda horária independente.
- A seleção deve ser executada no servidor, sem escolha manual de número ou intervenção do operador, com registro auditável do grupo, conjunto elegível, método/versão do mecanismo aleatório, instante da execução, número sorteado e resultado.
- O único ganhador recebe integralmente o fundo de premiação do grupo completo: R$ 500,00 brutos, correspondente aos 50% destinados ao prêmio.
- Depois do fechamento e sorteio, o sistema cria automaticamente o próximo grupo global, inicialmente vazio, para receber novas emissões.
- A fila e o grupo são globais: não criar filas ou grupos independentes por loja, cambista ou modalidade de pagamento.
- Cada título preserva sua loja, cambista/operador, modalidade de pagamento, sequência, grupo e dados de auditoria.
- A reserva de vagas e a vinculação de títulos devem ser atômicas e protegidas contra concorrência. Duas emissões simultâneas não podem ocupar a mesma posição, exceder 200 títulos ou perder/duplicar títulos.
- O fechamento, a apuração do fundo de premiação, a seleção e gravação do único ganhador e a criação do grupo seguinte devem ocorrer de forma transacional, consistente e idempotente.
- A quantidade de 200 títulos/números distintos e a existência de um único ganhador por grupo são regras aprovadas. Não deixar esses valores como parâmetros livres por loja.
- Os 200 números da sorte serão sequenciais, únicos dentro do grupo e formatados com zeros à esquerda, mantendo largura fixa. A quantidade de dígitos da máscara deverá ser definida na implementação sem permitir perda dos zeros à esquerda.

## 4. Pagamento e condição para emissão do título

São aceitas duas modalidades de pagamento: **Pix via QR Code** e **dinheiro em espécie**.

### 4.1 Pagamento por Pix

- A operação gera uma cobrança Pix de R$ 5,00.
- A apresentação do QR Code ou a criação da cobrança não confirma o pagamento.
- A emissão definitiva do Título de Capitalização e sua entrada na fila/grupo ficam condicionadas à confirmação efetiva do pagamento.
- A confirmação deverá ocorrer por webhook validado e/ou consulta confiável ao provedor, com reconciliação quando necessário.
- O servidor deve validar a cobrança, valor, moeda, referência e estado efetivo do pagamento.
- Webhooks repetidos, atrasados ou fora de ordem não podem duplicar pagamento, título, posição na fila, participação, comissão ou registro financeiro.
- Enquanto o Pix não estiver confirmado, a operação permanece pendente e não gera título definitivo nem ocupa vaga no grupo. Se a cobrança não for paga e expirar, a operação é encerrada sem número da sorte; a vaga continua livre para outro comprador.

### 4.2 Pagamento em dinheiro

- O participante entrega R$ 5,00 em espécie ao operador/cambista da maquininha.
- A emissão do título somente é autorizada depois que o operador confirmar manualmente o recebimento do dinheiro na própria operação.
- A confirmação manual deve identificar o operador/cambista, a loja, a maquininha/sessão, o valor, a data e hora e a operação.
- A confirmação em dinheiro não pode ser tratada como confirmação Pix nem gerar cobrança Pix de compra ao participante.
- A emissão, a confirmação do recebimento e a vinculação ao grupo devem ser consistentes e protegidas contra duplicidade.

### 4.3 Emissão e impressão

- A emissão definitiva acontece somente após a confirmação válida de uma das duas modalidades.
- O documento emitido é um **Título de Capitalização**, não um cupom.
- O título impresso seguirá o modelo visual fornecido em 27/12/2026: fundo preto, moldura fina arredondada, identificação do produto em destaque no topo como **PIX PRÊMIO** (não usar APE como nome principal do título), subtítulo **TÍTULO DE CAPITALIZAÇÃO**, linha com **Nº DO GRUPO** e **Nº DA SORTE**, QR Code do título em área central, instrução de consulta e identificação institucional no rodapé.
- O campo **Nº DO GRUPO** identifica o grupo global ao qual o título pertence; o campo **Nº DA SORTE** identifica a numeração individual do título.
- O rodapé deve exibir **APE — Assessoria de Promoção e Eventos**, como mantenedora/plataforma responsável pelo produto. APE não substitui o nome comercial do produto no cabeçalho.
- O QR Code impresso é o QR Code do título, para consulta/autenticação e acesso ao fluxo correspondente; não confundir com QR Code de cobrança Pix.
- A imagem enviada é referência de formato e hierarquia visual, não define dimensões finais, acabamento ou especificação técnica de impressão.
- O QR Code do título deve permitir consulta/autenticação do título e acesso ao fluxo de prêmio, conforme autorização validada no servidor.
- A emissão deve ser idempotente: reenvios da mesma operação não podem produzir títulos adicionais.

## 5. Prêmio e resgate via Pix

- O prêmio é pago em dinheiro via Pix.
- O ganhador inicia o resgate pela leitura do QR Code do Título de Capitalização e informa sua chave Pix no fluxo existente.
- O QR Code, isoladamente, não comprova que o título é premiado nem autoriza pagamento. O servidor valida título, grupo, resultado, titularidade/estado do prêmio e elegibilidade.
- O pagamento só pode ser considerado concluído após confirmação confiável da transferência pelo mecanismo financeiro que vier a ser aprovado.
- O prêmio não é pago em espécie pelo cambista.
- A operação de resgate deve ser única, auditável, transacional e idempotente. Repetições, concorrência ou timeout não podem causar pagamento duplicado.
- O ganhador deve visualizar o valor do prêmio e as condições aplicáveis antes de confirmar a solicitação.
- O prazo de resgate é de até 7 dias corridos contados da publicação do resultado; após esse prazo, o crédito de prêmio não resgatado expira e fica destinado à plataforma APE.

## 6. Fechamento de caixa, repasse do cambista e bloqueio do produto

O processo de acerto do cambista no Pix Prêmio seguirá o mesmo fluxo operacional já especificado para o Super Sena, respeitando os percentuais próprios do Pix Prêmio. A referência de processo é a seção 9 de `docs/SUPER_SENA.md`.

### 6.1 Fechamento individual do cambista

- O fechamento é individual por cambista/login. Não agrupar vendas, obrigações ou cobranças de cambistas diferentes. Cada ciclo de acerto considera as vendas do respectivo período de 24 horas encerrado às 18h, horário de Brasília (`America/Sao_Paulo`).
- Reutilizar, quando tecnicamente compatível, a infraestrutura de fechamento existente (incluindo `CashierSettlement`), com apuração, prévia/revalidação, snapshot imutável, concorrência controlada e proteção contra duplicidade.
- O fechamento deve apurar separadamente as vendas Pix e as vendas em dinheiro, além da distribuição econômica do Pix Prêmio.
- O valor recebido em espécie permanece no caixa do cambista até o fechamento e deve ser repassado integralmente conforme a cobrança de acerto.
- A cobrança de repasse corresponde ao valor bruto integral das vendas em dinheiro do período. Não descontar dela a participação de 20% do cambista nem qualquer outra parcela.
- A participação do cambista (20%) é calculada separadamente sobre as vendas elegíveis confirmadas, de acordo com o snapshot de distribuição dos títulos. Não compensar esse crédito com a cobrança de dinheiro em espécie.
- A participação de 20% do cambista é creditada automaticamente na carteira no próprio fechamento diário às 18h, junto com a apuração e geração da cobrança de repasse, independentemente da quitação posterior da cobrança. O bloqueio do produto permanece até a quitação integral.

### 6.2 Momento e geração da cobrança

- O fechamento automático do acerto do cambista ocorre a cada 24 horas, às **18h**, no horário de Brasília (`America/Sao_Paulo`, atualmente UTC−03:00), seguindo o mesmo mecanismo de fechamento, cobrança, bloqueio, quitação e desbloqueio do Super Sena.
- O fechamento é processado a cada 24 horas, às **18h**, separadamente por cambista/login. Cada cambista possui seu próprio ciclo de 24 horas; não agrupar cambistas nem fechar por grupo de títulos. O grupo global do Pix Prêmio continua sendo fechado ao completar 200 títulos, independentemente do horário do acerto financeiro.
- Gerar uma cobrança Pix individual para cada cambista, correspondente ao valor bruto integral das vendas em dinheiro do período.
- A cobrança deve conter valor exato em centavos, identificador único e vínculo inequívoco com o cambista e o fechamento.
- A execução deve ser resiliente a indisponibilidade, reinicialização e reprocessamento; não pode perder fechamentos nem criar cobranças duplicadas.

### 6.3 Bloqueio após fechamento e desbloqueio após acerto

- Após a geração da cobrança de fechamento, bloquear novas emissões do Pix Prêmio para o login do cambista até a quitação integral do acerto.
- O bloqueio é por produto e por login/cambista, não por maquininha física. Todas as sessões e maquininhas vinculadas ao mesmo login devem respeitá-lo.
- A pendência do Pix Prêmio bloqueia somente o Pix Prêmio; não deve bloquear o Super Sena nem outros produtos que estejam regulares.
- O bloqueio deve ser aplicado no backend em toda operação de emissão. Desabilitar controles na interface não é suficiente.
- O sorteio e a contemplação do grupo não dependem de o cambista já ter quitado seu acerto. A situação de pagamento do cambista não pode alterar, excluir, suspender ou invalidar títulos confirmados nem interferir na seleção do ganhador.
- O estado de acerto de cada cambista é individual. O sistema deve manter a situação de cada fechamento/cobrança separada, inclusive quando houver vários cambistas com vendas no mesmo grupo.

### 6.4 Quitação automática por Pix

- Quando o cambista pagar a cobrança de acerto por Pix, o sistema reconhece a confirmação por webhook validado e/ou consulta confiável, com reconciliação.
- Após a confirmação integral, marcar cobrança e fechamento como quitados, registrar a quitação e desbloquear automaticamente o Pix Prêmio para aquele login. A participação de 20% já terá sido creditada uma única vez no fechamento automático e não pode ser creditada novamente na quitação.
- A quitação, o crédito e o desbloqueio devem ser consistentes, transacionais e idempotentes.
- Webhooks repetidos ou consultas concorrentes não podem duplicar quitação, crédito ou desbloqueio.
- Se o provedor confirmar o pagamento e ocorrer falha interna, o sistema deve reconciliar e concluir o processamento sem exigir intervenção manual.

### 6.5 Quitação presencial e confirmação administrativa

- Quando o cambista fizer o acerto presencialmente em dinheiro, o Administrador Geral confirma o recebimento integral por um botão/ação no painel administrativo.
- A ação deve identificar cambista e fechamento/cobrança, registrar o valor integral recebido, administrador responsável, data/hora e observação/referência opcional.
- Depois da confirmação administrativa, o sistema executa automaticamente a quitação do fechamento e o desbloqueio do Pix Prêmio. A participação de 20% já terá sido creditada no fechamento automático e não pode ser creditada novamente.
- O botão serve para confirmar o recebimento presencial; não deve ser necessário executar manualmente etapas adicionais de crédito ou desbloqueio.
- Não permitir baixa parcial. Divergência de valor deve permanecer pendente para tratamento administrativo, sem liberar o produto.
- A confirmação manual e a confirmação por webhook devem convergir para a mesma rotina central de quitação.

### 6.6 Integridade do fechamento

- Cada cobrança pertence a um único cambista e a um único fechamento.
- O total bruto CASH devido e a participação de 20% do cambista são valores distintos e não compensáveis. A participação do cambista é creditada uma única vez no fechamento automático das 18h.
- A quitação deve ser integral, auditável e idempotente.
- Preservar histórico de vendas, grupos, fechamentos, cobranças, quitações, confirmações manuais, créditos e desbloqueios.
- Não lançar vendas em dinheiro como débitos na carteira do cambista nem criar saldo negativo para representar repasse.
- Não permitir que a situação financeira de um cambista afete o fechamento, sorteio ou prêmio de outro cambista.

## 7. Áreas, permissões e responsabilidades

- **Administrador Geral:** administra lojas e cambistas, acompanha grupos, títulos, sorteios, prêmios, fechamentos, cobranças, quitações e bloqueios; confirma recebimentos presenciais integrais.
- **Administrador da Loja:** acompanha a operação e os registros da própria loja, conforme permissões da plataforma.
- **Cambista/operador:** emite títulos após recebimento confirmado, consulta suas vendas e fechamentos e realiza o acerto devido.
- **Participante/ganhador:** consulta o título e, se contemplado, solicita o recebimento do prêmio via Pix.
- Toda autorização, vínculo de loja, operador, título e prêmio é validada no servidor.

## 8. Segurança, auditoria e integridade

- O preço de R$ 5,00, a distribuição 50%/30%/20%, a modalidade de pagamento, o grupo e o estado do título são definidos/validados no servidor.
- Títulos, grupos, resultados, pagamentos, comissões, cobranças, quitações e resgates devem manter trilha de auditoria.
- Nenhum título confirmado pode ser apagado, duplicado, transferido de grupo ou excluído da apuração por conveniência operacional.
- A fila global e o fechamento de grupo devem ser protegidos contra concorrência.
- Webhooks e reconciliações devem convergir para rotinas centrais idempotentes.
- Timeouts ou respostas incertas do provedor não autorizam repetição cega de transferências.
- Não executar deploy, migrações em produção, transferências reais ou geração de APK sem autorização expressa.
- Esta especificação descreve o comportamento esperado; não prova que esteja implementado. Antes de alterar código, auditar modelos, serviços, rotas, workers, integrações e testes existentes.

## 9. Identidade da plataforma e portfólio de produtos

- A plataforma/mantenedora é **APE — Assessoria de Promoção e Eventos**.
- Os produtos atualmente pertencentes à APE são **Pix Prêmio** e **Super Sena**.
- APE é a identificação institucional da plataforma e deve aparecer no rodapé dos títulos/recibos; o cabeçalho de cada impressão identifica o produto correspondente.
- Não apresentar APE como se fosse o nome do produto nem misturar as identidades comerciais de Pix Prêmio e Super Sena.

## 10. Decisões pendentes — não presumir

1. **Largura exata da numeração:** confirmar quantos dígitos terá a máscara com zeros à esquerda para os 200 números do grupo.
2. **Publicação do resultado:** definir apenas os detalhes de apresentação/publicação do resultado, mantendo o sorteio automático no servidor e seu registro auditável.
4. **Integração financeira:** provedor, contas, APIs, webhooks, variáveis de ambiente, fluxo de cobrança e transferência do prêmio ainda não estão definidos.
5. **Tratamento operacional de falha técnica:** definir procedimento administrativo quando ocorrer indisponibilidade durante confirmação, alocação ou execução do sorteio, sem invalidar pagamentos confirmados.

## 11. Regras aprovadas — resumo operacional

- Preço fixo por título: R$ 5,00.
- Distribuição econômica: 50% ganhador/prêmio, 30% plataforma e 20% cambista.
- Uma única fila global do Pix Prêmio.
- Um único grupo global em formação por vez.
- 200 títulos confirmados e 200 números da sorte distintos por grupo, sem repetição, em sequência com zeros à esquerda.
- Um único sorteio automático pelo servidor por grupo fechado, selecionando um dos 200 números e gerando um único ganhador.
- Prazo de resgate de até 7 dias; após a expiração, o crédito não resgatado fica para a plataforma APE.
- Crédito dos 20% do cambista no fechamento automático das 18h, sem novo crédito na quitação.
- Prêmio bruto do grupo completo: R$ 500,00, correspondente aos 50% destinados ao ganhador.
- Pagamento do participante por Pix via QR Code ou dinheiro em espécie.
- Pix do participante só confirma por webhook validado/consulta confiável; dinheiro só confirma por ação manual do operador.
- Emissão de Título de Capitalização somente após confirmação do pagamento.
- Prêmio em dinheiro, resgatável via Pix pela leitura do QR Code e informação da chave Pix.
- Fechamento do acerto individual de cada cambista a cada 24 horas, às 18h; cobrança, bloqueio, quitação e desbloqueio seguem o fluxo do Super Sena, com os percentuais próprios do Pix Prêmio.
- Integração financeira ainda não definida.

## 12. Manutenção desta especificação

- Este arquivo é a especificação de trabalho do Pix Prêmio.
- Novas decisões aprovadas devem ser incorporadas aqui, substituindo regras incompatíveis e registrando claramente o que permanece pendente.
- O documento original `docs/originais/MEU_VALE_PIX.md` deve permanecer preservado e não deve ser editado.
- A especificação do Super Sena é referência apenas para o processo operacional de fechamento/repasse/bloqueio/desbloqueio expressamente reutilizado aqui; suas regras comerciais não devem ser copiadas para o Pix Prêmio.


---

## Adendo de integração APE — decisões operacionais consolidadas (27/12/2026)

Este adendo registra as decisões mais recentes para a operação unificada de Pix Prêmio e Super Sena. Em caso de conflito, prevalece quanto a acesso, perfil do cambista, maquininha, fechamento, carteira, bloqueio, quitação e responsabilidade administrativa. As regras de premiação e percentuais continuam sendo as específicas deste produto.

### Acesso único pela maquininha e conta do cambista

- A maquininha/APK é o acesso operacional único do cambista aos dois produtos. A tela principal apresenta Pix Prêmio e Super Sena, cada um com sua interface de operação/jogo.
- O aplicativo terá menu do Cambista e, conforme as permissões do usuário, menu de Administração.
- O Administrador Geral é o responsável por criar/cadastrar cada cambista.
- O cambista usa um único login nos dois produtos e pode acessar quantas maquininhas tiverem o aplicativo instalado.
- Movimentos, caixa, cobranças, carteira, comissão, bloqueios e disponibilidade para saque são vinculados à conta do usuário, não ao aparelho. Todas as maquininhas autenticadas com a mesma conta exibem o mesmo estado atualizado.
- A antiga área de administrador da loja do Pix Prêmio deve ser enquadrada como área de cambista quando corresponder à função operacional. Não manter tipos ou áreas paralelas de cambista por produto.
- A padronização de áreas não concede privilégios automáticos: as permissões continuam contextuais por produto, função e escopo, verificadas no servidor. O Administrador Geral mantém o controle global.
- O APK existente e as interfaces web devem ser adaptados à experiência unificada. O escopo do APK inclui operação dos dois produtos, consulta, emissão, impressão, resgate e menu financeiro, conforme aplicável.
- O Super Sena mantém a opção de jogo online pelo jogador, utilizando/adaptando a área de jogador existente. A unificação da maquininha não remove o canal online.

### Menu comum do Cambista

A área do Cambista deverá apresentar, conforme permissões:
- movimentos operacionais e financeiros;
- demonstrativo e histórico de fechamento;
- comissão acumulada, inclusive quando bloqueada;
- carteira digital, distinguindo valores bloqueados e disponíveis;
- solicitação de saque da comissão liberada;
- cobranças de repasse geradas pela plataforma, com acesso ao QR Code para pagamento;
- consulta e registro de despesas nos fluxos autorizados.

A experiência é comum, mas não mistura percentuais, saldos, ledgers, cobranças ou regras econômicas dos produtos. Cada lançamento conserva o produto de origem.

### Fechamento e apuração automáticos

- O fechamento individual do cambista ocorre automaticamente a cada ciclo de 24 horas, no encerramento diário às **24h (meia-noite)**, considerando o fuso operacional da plataforma (America/Sao_Paulo). Esta decisão substitui qualquer referência anterior a fechamento às 18h.
- O servidor apura os movimentos, calcula os valores devidos à plataforma e calcula a comissão conforme as regras próprias do produto.
- O resultado do fechamento fica visível ao cambista, com valores discriminados e rastreáveis.
- A comissão é lançada na carteira digital no fechamento e fica visível ao cambista, mas bloqueada para saque enquanto a cobrança de repasse correspondente estiver pendente.
- O sistema gera e disponibiliza a cobrança de repasse, com valor exato, identificador único e QR Code.
- O Administrador Geral não realiza apuração, cálculo, fechamento, crédito de comissão ou desbloqueio rotineiro. Essas tarefas são automáticas.

### Quitação, desbloqueio e única ação manual

- Quando o pagamento da cobrança for confirmado automaticamente pelo provedor, o servidor registra a quitação, libera a comissão bloqueada para saque e desbloqueia as operações do produto correspondente para aquele login.
- A confirmação deve ser efetiva e validada no servidor. Geração, apresentação ou leitura do QR Code não comprova pagamento.
- A única intervenção financeira manual do Administrador Geral é confirmar o recebimento quando o cambista pagar presencialmente, fora da confirmação automática do provedor.
- O Administrador Geral acessa a cobrança/fechamento, confere o recebimento integral e registra a confirmação. A ação deve identificar cambista, produto, fechamento, cobrança, valor, administrador responsável e data/hora, com referência/observação quando aplicável.
- Após essa confirmação manual, o servidor executa automaticamente a quitação, libera a comissão para saque e desbloqueia as operações correspondentes em todas as maquininhas do cambista. Não há etapa manual adicional para apurar, creditar ou desbloquear.
- A confirmação manual exige permissão administrativa e não pode ser feita pelo próprio cambista. Não permitir baixa parcial quando o acerto exigir quitação integral; divergências permanecem pendentes.
- O Administrador Geral acompanha o financeiro por painéis e relatórios, sem precisar apurar manualmente operações ou pagamentos confirmados automaticamente.
- O bloqueio é por login e por produto: uma pendência em um produto não bloqueia automaticamente o outro. Todas as maquininhas do mesmo login respeitam o estado de bloqueio do produto.

### Provedores financeiros congelados

- Não escolher, migrar, substituir, remover, reconfigurar ou unificar agora os provedores financeiros.
- Preservar o estado atual: **Asaas no Pix Prêmio** e **Mercado Pago no Super Sena**.
- A intenção futura de avaliar uma instituição financeira comum não autoriza iniciar a mudança. Taxas, instituição comum e eventual migração permanecem pendentes de estudo e aprovação expressa.
- Concluir as demais partes da plataforma sem alterar as integrações existentes e sem ativar novos fluxos de pagamento real.

### Limpeza de legado e validação

- Inventariar rotas, telas, perfis, tipos, serviços, jobs, dependências e fluxos legados antes de remover qualquer componente.
- Remover duplicidades e código obsoleto somente após confirmar que não há consumidores ativos e preservar os dados históricos.
- Este adendo documenta o comportamento esperado; não comprova que APK, web, backend ou banco já estejam implementados. Cada requisito deverá ser auditado e testado antes de ser declarado concluído.
