# Especificação funcional oficial — Super Sena

**Status:** versão reformulada para revisão e aprovação das regras comerciais e operacionais.  
**Escopo:** este documento define somente as regras próprias do produto Super Sena. Pagamento de títulos, resgate de prêmios via leitura do QR Code e informação da chave Pix, transferências, carteira, comissão do cambista, fechamento, cobrança, segurança, administração e integrações seguem a estrutura comum da APE descrita em `docs/INTEGRACAO_PRODUTOS_APE.md`.  
**Documento de origem preservado:** `docs/originais/SUPER_SENA.md`.

Este documento substitui as regras anteriores que sejam incompatíveis com as decisões atuais. As informações originais que continuam válidas foram mantidas. A cópia em `docs/originais/` é referência histórica e não deve ser editada durante esta revisão.

## 1. Produto e áreas do sistema

- O Super Sena é um produto de sorteio exclusivamente numérico. Um mesmo sorteio pode contemplar vários ganhadores, nas categorias dezena, centena, milhar, quina e sena. Essa é a diferença de modalidade em relação ao Pix Prêmio, que contempla um único ganhador por grupo.
- Não existem placas, formatos de placas, resultados de placas ou compatibilidade operacional com o Joga Placas.
- O sistema possui quatro áreas: pública, jogador, cambista e administrador.
- As áreas de jogador, cambista e administrador têm permissões e funcionalidades próprias.
- A página pública de apresentação é a entrada padrão do domínio. Termos de uso e verificação de recibo são páginas públicas complementares.
- A autorização e a propriedade dos registros são verificadas no servidor.

## 2. Numeração e geração do Título de Capitalização

- Todo número do Super Sena possui exatamente seis algarismos, no intervalo de `000000` a `999999`.
- Zeros à esquerda são significativos e devem ser preservados em armazenamento, processamento, exibição, impressão e consulta.
- O número da sorte do título é gerado automaticamente pelo sistema. O jogador e o cambista não escolhem nem digitam o número.
- A geração e a validação ocorrem no servidor.
- Cada título recebe um único número de seis algarismos e participa de uma única rodada.
- O resultado oficial de cada rodada também possui exatamente seis algarismos, no mesmo intervalo.

## 3. Categorias premiadas e critérios de acerto

O Super Sena possui exatamente cinco categorias premiadas:

| Categoria | Critério de acerto |
|---|---|
| Dezena | Acerto dos 2 últimos dígitos |
| Centena | Acerto dos 3 últimos dígitos |
| Milhar | Acerto dos 4 últimos dígitos |
| Quina | Acerto dos 5 últimos dígitos |
| Sena | Acerto exato dos 6 dígitos |

- Unidade não é uma categoria premiada e não recebe parte do valor da aposta.
- A comparação considera os algarismos finais do número da sorte do título e do resultado da rodada, preservando os seis dígitos.
- Quando um título satisfizer o critério de mais de uma categoria, será pago exclusivamente o prêmio da categoria de maior precisão.
- Não há acumulação de prêmios de categorias inferiores. O acerto de Sena, por exemplo, não soma também Quina, Milhar, Centena ou Dezena.
- Cada título pode gerar, no máximo, uma premiação por rodada.

## 4. Valor do Título de Capitalização, divisão da aposta e multiplicadores

### 4.1 Preço configurável e rateio contábil

- O valor inicial padrão da jogada é **R$ 5,00**, configurável pelo Administrador Geral para novas compras.
- O preço é definido no servidor pela configuração global do Administrador Geral; jogador e cambista não podem informar ou substituir o valor.
- O valor configurado corresponde a uma única aposta, dividida contabilmente em cinco parcelas, uma para cada categoria premiada. A divisão é calculada em centavos inteiros a partir do valor efetivamente gravado na compra.
- O cálculo usa `floor(totalCents / 5)` como parcela-base; os centavos restantes (`totalCents % 5`) são atribuídos integralmente à categoria Dezena. Essa é a regra determinística implementada em `src/domain/allocate-number-stake.ts`.
- A soma das cinco parcelas é sempre igual ao valor integral da aposta. Não há parcela destinada à Unidade.

| Categoria | Valor destinado |
|---|---:|
| Dezena | Parcela-base + todos os centavos restantes da divisão |
| Centena | Parcela-base (`floor(totalCents / 5)`) |
| Milhar | Parcela-base (`floor(totalCents / 5)`) |
| Quina | Parcela-base (`floor(totalCents / 5)`) |
| Sena | Parcela-base (`floor(totalCents / 5)`) |
| **Total** | **100% do valor configurado** |

### 4.2 Multiplicadores e valor de referência do prêmio

| Categoria | Base da categoria | Multiplicador | Prêmio correspondente |
|---|---:|---:|---:|
| Dezena | parcela calculada | 10× | parcela × 10 |
| Centena | parcela calculada | 100× | parcela × 100 |
| Milhar | parcela calculada | 1.000× | parcela × 1.000 |
| Quina | parcela calculada | 10.000× | parcela × 10.000 |
| Sena | parcela calculada | 100.000× | parcela × 100.000 |

O prêmio de um título é calculado aplicando-se somente o multiplicador da categoria de maior precisão acertada à parcela daquela categoria registrada no snapshot da compra. Não somar valores de categorias inferiores.

Todos os valores monetários devem ser representados e calculados em centavos inteiros. A configuração de preço, divisão e multiplicadores aplicada a um título deve ser registrada em snapshot imutável, utilizado na apuração e na conferência do prêmio. Alterações futuras de configuração não podem recalcular títulos já confirmados.

## 5. Vendas e operações

- Cada operação de venda corresponde a exatamente um título.
- Cada título recebe um único número de seis algarismos gerado automaticamente pelo servidor.
- Cada título participa de uma única rodada.
- Para realizar outra jogada, o jogador ou cambista deve iniciar uma nova operação independente.
- Não existe compra de vários títulos na mesma operação.
- Não existem carrinho, seleção de quantidade de títulos, quantidade de jogadas, repetição automática ou contratação de múltiplas rodadas em uma mesma operação.
- Cada título possui seu próprio registro de venda, pagamento, número, rodada, título e eventual premiação.
- O servidor valida o valor configurado, a geração do número e os dados da operação. O total da operação é o valor vigente persistido na compra.
- A intenção de compra e o registro definitivo devem preservar o snapshot das regras aplicadas ao título.

## 6. Rodadas, sorteio e apuração

- Cada rodada possui um único resultado numérico de seis algarismos.
- O agendador deve manter a programação de sorteios para uma janela operacional contínua de **24 horas**, com um sorteio a cada **15 minutos**, totalizando **96 sorteios por dia**.
- A programação deve ser contínua e antecipada; o sistema deve repor horários ausentes para manter a janela de 24 horas. A transição entre sorteios não pode interromper a alocação de títulos.
- Fuso operacional: UTC−03:00 (`Etc/GMT+3`).
- O sistema seleciona automaticamente a rodada válida para o título. Jogador e cambista não escolhem códigos nem horários de rodadas.
- O fechamento da rodada, a realização do sorteio e a apuração são etapas distintas.
- **A programação e a execução dos sorteios são independentes do fechamento financeiro do caixa dos cambistas.** Os sorteios continuam ocorrendo a cada 15 minutos, inclusive durante ou após o fechamento diário das 18h, sem serem pausados, adiantados, atrasados, cancelados ou condicionados à quitação de cobranças, ao crédito/liberação de comissão ou ao bloqueio financeiro de um cambista. O fechamento de caixa não fecha rodadas nem altera a programação do sorteio.
- O sorteio deve ser uniforme no intervalo de `000000` a `999999`, preservando zeros à esquerda.
- Rodadas fechadas ou sorteadas não podem receber participações retroativas.
- Cada título é vinculado a uma única rodada; não pode ser replicado para rodadas seguintes.
- A apuração considera somente títulos com participação confirmada e utiliza o snapshot de regras registrado no título.
- Não declarar um título como não premiado antes da publicação do resultado e da apuração oficial.
- Créditos ou registros de prêmios devem ser transacionais e idempotentes.

## 7. Formas de pagamento e confirmação

São aceitas exclusivamente duas formas de pagamento: **Pix** e **dinheiro em espécie**. Não há pagamento por carteira, cartão, NFC ou qualquer outra modalidade nesta especificação.

### 7.1 Pix

- A cobrança de cada título usa o valor persistido na compra, calculado a partir da configuração global vigente no momento da criação.
- O título só tem participação confirmada depois da confirmação efetiva do pagamento.
- QR Code Pix não é recibo nem prova suficiente de pagamento.
- A confirmação deve validar autenticamente o estado e os dados da cobrança junto ao provedor de pagamento.
- Webhook, consulta de status e reconciliação devem convergir para um único processo central, transacional e idempotente.
- Notificações repetidas, atrasadas ou fora de ordem não podem duplicar pagamento, título, participação, recibo, comissão ou prêmio.
- Enquanto o pagamento não estiver efetivamente confirmado, a operação permanece pendente e não gera participação válida nem Título de Capitalização oficial.

### 7.2 Dinheiro em espécie

- No fluxo de cambista, o cliente entrega em dinheiro o valor vigente da jogada, calculado e persistido pelo servidor na compra.
- O cambista registra a venda como recebida em dinheiro e o sistema confirma a emissão do título conforme o fluxo operacional.
- O valor recebido em espécie permanece no caixa do cambista até o fechamento do período.
- Cada venda deve permanecer rastreável no registro da compra, com cambista, operação, título, rodada, recibo, valor e modalidade de pagamento.
- **Não criar débito individual ou acumulado das vendas em espécie na carteira/ledger do cambista.** A obrigação de repasse é apurada no fechamento, por meio de cobrança própria.
- A venda em dinheiro não pode ser confundida com venda Pix nem gerar confirmação de Pix.

### 7.3 Emissão, alocação e Título de Capitalização

- Uma operação Pix pendente não recebe participação válida nem Título de Capitalização oficial antes da confirmação financeira.
- Após a confirmação do Pix, o sistema conclui a emissão do título e o vincula automaticamente a uma rodada futura válida.
- No fluxo de dinheiro, o recebimento, o registro da venda, a emissão e o vínculo com a rodada devem ser consistentes e protegidos contra duplicidade.
- Se não houver rodada válida no instante da confirmação, a operação e o recebimento permanecem registrados em estado pendente de alocação para tratamento automático posterior. Não descartar uma venda já recebida nem emitir Título de Capitalização oficial antes da conclusão da alocação.
- Conflitos de concorrência exigem retry transacional limitado, com nova validação do horário e da rodada disponível.
- O Título de Capitalização oficial possui código único `SQ-` e QR Code interno de consulta. Só fica disponível depois que o pagamento estiver confirmado e o título estiver vinculado à rodada.
- A consulta pública do QR Code lê os dados oficiais do servidor e considera somente títulos confirmados.
- O Título de Capitalização impresso de venda realizada por cambista só fica disponível após a confirmação do pagamento e a conclusão da alocação.

### 7.4 Título de Capitalização impresso

- A impressão do Super Sena seguirá o mesmo modelo institucional de Título de Capitalização já definido para o Pix Prêmio: fundo preto, moldura fina arredondada, QR Code central, instruções de consulta e identificação da mantenedora no rodapé.
- O cabeçalho deve identificar o produto como **SUPER SENA**, seguido de **TÍTULO DE CAPITALIZAÇÃO**. Não usar “APE” como nome principal do produto. O documento entregue ao participante é sempre o próprio Título de Capitalização.
- No Super Sena, imprimir somente o campo **Nº DA SORTE**, correspondente ao número individual de seis algarismos do título.
- **Não imprimir Nº DO GRUPO** no título do Super Sena, pois o produto não utiliza grupo.
- O rodapé deve exibir **APE — Assessoria de Promoção e Eventos**, como mantenedora/plataforma responsável.
- O QR Code é o código interno do Título de Capitalização para consulta/autenticação; não confundir com QR Code de cobrança Pix.
- O modelo visual de Título de Capitalização já existente será reaproveitado, mantendo os campos próprios de cada produto: no Super Sena, somente Nº DA SORTE; no Pix Prêmio, Nº DO GRUPO e Nº DA SORTE.

## 8. Comissão dos cambistas

- A comissão do cambista é fixa em **20% da arrecadação bruta elegível de todas as vendas confirmadas atribuídas a ele**, abrangendo vendas em dinheiro (CASH) e Pix.
- A comissão do cambista é calculada conforme a regra percentual vigente sobre o valor efetivamente vendido, preservando o valor e a comissão registrados em cada compra.
- Não existem condições variáveis de comissão por fornecimento de material. Remover a regra antiga de 10%/20% e os campos de configuração exclusivos dessa regra (incluindo `suppliesMaterial` e taxa configurável, quando aplicáveis), preservando os dados históricos.
- A comissão é calculada em centavos inteiros e registrada de forma transacional e idempotente.
- A comissão é apurada separadamente do valor devido pelas vendas em dinheiro. **Não descontar nem compensar comissão na cobrança de repasse.**
- No fechamento automático diário das 18h, o sistema lança a comissão calculada na **carteira digital única do cambista**, compartilhada com os demais produtos APE. O lançamento fica imediatamente visível, identificado como originário do Super Sena, mas permanece **bloqueado para saque** enquanto a cobrança de repasse do Super Sena correspondente estiver pendente.
- Após a quitação integral da cobrança, o sistema libera para saque o saldo de comissão já lançado no fechamento. A quitação não gera novo crédito nem duplica a comissão.
- Não aplicar ao Super Sena os percentuais de distribuição ou regras financeiras do Pix Prêmio.

## 9. Fechamento, repasse do cambista e carteira digital

O acerto financeiro do Super Sena é independente do Pix Prêmio. O dinheiro recebido dos clientes em vendas `CASH` permanece no caixa do cambista até o fechamento. A comissão é apurada separadamente e não reduz o valor a repassar.

### 9.1 Fechamento automático individual a cada 24 horas, às 18h

- O sistema executa automaticamente o fechamento do caixa de cada cambista **a cada 24 horas, às 18h**, no horário de Brasília (`America/Sao_Paulo`).
- O processo é individual por cambista/login. Não agrupar vendas ou cobranças de cambistas diferentes, nem fechar por maquininha ou rodada.
- O fechamento financeiro das 18h é um processo contábil/de repasse independente: não fecha rodadas, não executa sorteios e não modifica a agenda contínua de 96 sorteios diários. A programação dos sorteios não aguarda o fechamento nem a quitação do caixa.
- Aproveitar a infraestrutura existente de `CashierSettlement`, incluindo apuração, prévia/revalidação quando aplicável, snapshot imutável, controles de concorrência e proteção contra execução duplicada.
- Apurar e congelar, por cambista/login e período, no mínimo: total bruto de vendas em dinheiro (`CASH`), total de vendas Pix, arrecadação bruta elegível, comissão de 20% e demais totais necessários à conciliação.
- Gerar automaticamente uma **cobrança Pix individual** para o cambista, pelo valor bruto integral das vendas `CASH` do período. O valor da cobrança não pode ser reduzido pela comissão.
- A cobrança deve possuir QR Code, valor exato em centavos, identificador único e vínculo inequívoco com o cambista e o fechamento.
- No próprio fechamento, lançar automaticamente na carteira a comissão de 20% calculada sobre a arrecadação bruta elegível confirmada (`CASH` + Pix). O lançamento é visível, mas bloqueado para saque até a quitação integral da cobrança correspondente.
- Após gerar a cobrança, bloquear automaticamente novas emissões do Super Sena para aquele login até a quitação integral.
- Fechamento, apuração, cobrança e lançamento da comissão são automáticos. O Administrador Geral não fecha caixa, calcula comissão nem realiza crédito rotineiro.
- A execução automática deve ser resiliente a indisponibilidade, reinicialização e reprocessamento: não pode perder o fechamento das 18h nem criar fechamento, cobrança ou crédito duplicado. Registrar falhas e permitir recuperação auditável.

### 9.2 Quitação automática por Pix

- **Configuração provisória:** o Mercado Pago recebe os pagamentos Pix dos títulos; o Asaas executa toda saída financeira da plataforma, sem exceção, incluindo transferência de prêmios aos ganhadores e saque da carteira consolidada do cambista. Essa divisão será mantida até que seja escolhido um único provedor que atenda aos dois fluxos. Não tratar os fornecedores atuais como definitivos.
- O sistema reconhece a confirmação efetiva da cobrança pelo Mercado Pago, por webhook validado e/ou consulta confiável de status e reconciliação.
- Após a confirmação integral, o servidor marca cobrança e fechamento como quitados, registra a quitação, libera para saque a comissão que já foi lançada no fechamento e desbloqueia o Super Sena para aquele login.
- A quitação não cria um segundo crédito de comissão. O crédito ocorre uma única vez no fechamento.
- A atualização do fechamento, a liberação da comissão e o desbloqueio devem ocorrer de forma consistente, transacional e idempotente.
- Webhooks repetidos, atrasados ou reprocessados, assim como consultas concorrentes, não podem duplicar quitação, crédito ou liberação.
- Se o provedor confirmar o pagamento e ocorrer falha interna, o sistema deve reconciliar e concluir automaticamente o processamento sem exigir intervenção manual, mantendo trilha de auditoria.

### 9.3 Recebimento presencial e confirmação administrativa

- Quando o cambista fizer o acerto presencialmente, fora da confirmação automática do provedor, o **Administrador Geral** confirma o recebimento integral por ação no painel administrativo.
- A ação identifica cambista, produto, fechamento e cobrança; registra valor integral recebido, administrador responsável, data/hora e referência/observação opcional.
- Após a confirmação manual, o servidor executa automaticamente a quitação, libera para saque a comissão já lançada no fechamento e desbloqueia o Super Sena para aquele login.
- A ação administrativa serve somente para confirmar o recebimento presencial. Não há etapa manual adicional para apurar, calcular, creditar comissão ou desbloquear.
- A confirmação exige permissão administrativa e não pode ser feita pelo próprio cambista. Não permitir baixa parcial; divergências permanecem pendentes.
- A confirmação manual e a confirmação do provedor convergem para a mesma rotina central de quitação, transacional e idempotente.

### 9.4 Bloqueio independente por produto e por login

- A pendência do fechamento bloqueia somente o produto **Super Sena** para o login do cambista.
- O bloqueio acompanha a identidade/login, não uma maquininha específica: todas as maquininhas e sessões vinculadas ao mesmo login devem bloquear novas emissões do Super Sena.
- O Pix Prêmio continua disponível se estiver regular. Uma pendência financeira do Pix Prêmio bloqueia somente o Pix Prêmio.
- Os produtos mantêm fechamentos, apurações, cobranças, obrigações e estados de bloqueio independentes. A carteira digital e o fluxo de saque são únicos por cambista e compartilhados entre todos os produtos APE.
- O bloqueio deve ser validado obrigatoriamente no backend em toda rota/caso de uso que emita título. Ocultar ou desabilitar botão na interface não é suficiente.

### 9.5 Carteira digital e histórico

- A comissão de 20% do Super Sena é lançada no fechamento na **carteira digital única do cambista**, junto com os créditos provenientes dos demais produtos APE.
- A carteira apresenta um saldo consolidado, com a separação necessária entre valores disponíveis e valores bloqueados. Cada lançamento mantém sua origem (produto, fechamento e cobrança) para auditoria e conciliação; essa identificação não cria carteiras nem saldos de saque separados por produto.
- A quitação integral da cobrança do Super Sena libera somente os créditos deste produto que estavam bloqueados por essa cobrança. A quitação de um produto não libera créditos bloqueados de outro produto, nem uma pendência em um produto bloqueia créditos já liberados dos demais.
- O cambista solicita **um único saque** pela carteira consolidada, usando o total disponível acumulado de todos os produtos. Não exigir saques separados por produto. O saque deve respeitar apenas o saldo total disponível, sem incluir valores ainda bloqueados.
- Não lançar vendas `CASH` como débitos na carteira, não acumular obrigação como saldo negativo e não compensar comissão contra o valor bruto devido.
- Manter auditável o histórico de operações criado pela própria APE após a implantação. Não importar histórico de sistemas ou bancos de dados anteriores.

### 9.6 Integridade e não duplicidade

- A cobrança pertence a um único cambista e a um único fechamento; nunca compartilhar cobranças entre cambistas.
- Pagamento Pix e confirmação manual devem convergir para uma única rotina transacional de quitação.
- O fechamento lança a comissão uma única vez na carteira única, com identificação do produto de origem; a quitação apenas libera o valor bloqueado correspondente àquela cobrança e remove o bloqueio daquele produto.
- A cobrança corresponde ao total bruto CASH do fechamento, e a comissão corresponde a 20% da arrecadação bruta elegível CASH + Pix. São valores distintos e não compensáveis.
- Preservar registros históricos de acertos antigos, mas não reutilizar o modelo revogado de débito em carteira para novas vendas ou fechamentos.

## 10. Resultados, prêmios e títulos

- Os estados do sistema devem distinguir rodada aguardando sorteio, resultado publicado, título premiado e título não premiado.
- A apuração considera somente títulos confirmados e usa os snapshots de regras registrados na venda.
- Cada título pode receber somente a premiação da categoria de maior precisão acertada, sem acumulação.
- Créditos e baixas de prêmios devem ser transacionais e idempotentes.
- Todo prêmio do Super Sena é sacável exclusivamente dentro da plataforma, mediante leitura do QR Code do Título de Capitalização, informação da chave Pix e transferência validada pelo servidor. Nenhum prêmio é entregue em espécie, em mercadoria ou por fora da plataforma.
- Para prêmios acima de **R$ 1.000,00**, aplicar taxa total de **10%**, composta por 5% de taxa de transação bancária e 5% de taxa administrativa. Não aplicar desconto geral aos prêmios de até R$ 1.000,00.
- A solicitação, validação, cálculo da taxa e liberação do pagamento devem ser auditáveis e idempotentes; informar o valor líquido ao ganhador antes da confirmação.
- O título e a consulta pública devem refletir o estado oficial do título e do prêmio, sem expor dados pessoais desnecessários.

## 11. Segurança, auditoria e integridade

- Autorização e propriedade dos registros são verificadas no servidor.
- O número da sorte do título, o preço, a modalidade de pagamento, a rodada e os cálculos financeiros não podem ser definidos ou alterados livremente pelo cliente.
- Lançamentos financeiros, alterações administrativas, confirmações de pagamento, comissões, obrigações e reconciliações devem ser auditáveis.
- Operações financeiras e de emissão devem ser transacionais e idempotentes.
- Webhooks e retentativas não podem gerar duplicidade de títulos, pagamentos, participações, títulos, comissões, obrigações, baixas ou prêmios.
- Não expor segredos em código, documentação ou logs.
- Não importar usuários, apostas, vendas, sorteios, resultados, prêmios, saldos ou comissões de outro sistema.
- Esta especificação define o comportamento esperado; não prova que cada requisito esteja implementado ou testado. Antes de qualquer alteração de código, o estado implementado deve ser verificado nos módulos, rotas, modelos e testes existentes.

## 12. Pendências para definição

As regras comerciais e operacionais já confirmadas foram incorporadas às seções correspondentes. Permanecem em aberto apenas os pontos abaixo:

1. **Falha ou indisponibilidade de rodadas:** definir o procedimento operacional e administrativo quando o pagamento já foi recebido, mas a alocação do título não consegue ser concluída. A venda e o pagamento devem permanecer registrados; não descartar a operação nem emitir recibo definitivo antes da alocação.
2. **Saldo divergente na quitação manual:** definir o procedimento quando o valor entregue pelo cambista não corresponder ao valor integral da cobrança. Não permitir baixa parcial.
3. **Períodos e relatórios financeiros:** definir filtros, períodos de consulta e retenção dos históricos, sem apagar registros contábeis.

### Regras já definidas — não são pendências

- Configuração provisória: Mercado Pago para pagamento dos títulos e Asaas para todos os saques e transferências, incluindo prêmios do Super Sena e saque da carteira consolidada do cambista. A arquitetura deve permitir substituir os dois adaptadores por um único provedor futuramente, mediante decisão expressa.
- Sorteios a cada 15 minutos, durante 24 horas: 96 sorteios por dia.
- Números repetidos em títulos diferentes da mesma rodada são permitidos.
- Fechamento automático e individual do caixa de cada cambista a cada 24 horas, às 18h, horário `America/Sao_Paulo`.
- Comissão fixa de 20% sobre a arrecadação bruta elegível (`CASH` + Pix), lançada na carteira única no fechamento e bloqueada para saque até a quitação integral da cobrança correspondente.
- Carteira digital única por cambista, acumulando comissões dos produtos APE; saque consolidado em uma única solicitação, somente sobre o saldo disponível.
- A cobrança de repasse corresponde ao valor bruto integral das vendas em dinheiro, sem desconto da comissão.
- Pagamento da cobrança por Pix: confirmação efetiva pelo servidor, quitação, liberação da comissão já creditada e desbloqueio automático do Super Sena.
- Pagamento presencial: confirmação integral pelo Administrador Geral; o servidor executa automaticamente quitação, liberação da comissão já creditada e desbloqueio.
- Bloqueio do Super Sena por login/cambista, abrangendo todas as maquininhas, sem bloquear o Pix Prêmio.

## 13. Identidade institucional e portfólio

- A mantenedora da plataforma é **APE — Assessoria de Promoção e Eventos**.
- Os produtos atuais da plataforma são **Pix Prêmio** e **Super Sena**. Ambos emitem **Títulos de Capitalização**.
- APE é a identidade institucional da plataforma e deve aparecer no rodapé dos títulos/títulos; o cabeçalho deve identificar o produto específico.

## 14. Manutenção da especificação

- Esta é a especificação de trabalho para o Super Sena na nova plataforma.
- Alterações futuras de regras comerciais ou financeiras devem ser aprovadas e refletidas neste documento e nos testes correspondentes.
- O manual técnico deve refletir a implementação real, incluindo modelos de dados, estados, APIs, agendador, pagamentos, carteira, comissões, auditoria e procedimentos de recuperação.
- A cópia em `docs/originais/SUPER_SENA.md` deve permanecer preservada como referência da especificação recebida do repositório original.

## Interface administrativa compacta do cambista

A administração do cambista deve ser uma tela única, compacta e predominantemente visual, sem textos explicativos longos. Pix Prêmio e Super Sena podem aparecer na mesma tela, em blocos pequenos e claramente separados.

No bloco do Super Sena, exibir somente:
- total das vendas do fechamento;
- comissão do cambista, identificada como bloqueada enquanto o repasse estiver pendente;
- valor integral a repassar à plataforma;
- situação do fechamento/cobrança e botão para gerar/exibir o QR Code Pix de pagamento.

A comissão exibida durante a pendência é informativa e não reduz o valor integral a repassar. Após a confirmação efetiva da quitação pelo servidor, o crédito de comissão já lançado no fechamento é liberado na carteira única e fica imediatamente disponível para saque, sem gerar novo crédito.

Não misturar esses valores com os do Pix Prêmio. O bloqueio e a cobrança permanecem próprios do Super Sena.
