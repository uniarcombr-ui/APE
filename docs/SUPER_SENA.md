# Especificação funcional oficial — Super Sena

**Status:** versão reformulada para revisão e aprovação das regras comerciais e operacionais.  
**Escopo:** exclusivamente o produto Super Sena.  
**Documento de origem preservado:** `docs/originais/SUPER_SENA.md`.

Este documento substitui as regras anteriores que sejam incompatíveis com as decisões atuais. As informações originais que continuam válidas foram mantidas. A cópia em `docs/originais/` é referência histórica e não deve ser editada durante esta revisão.

## 1. Produto e áreas do sistema

- O Super Sena é um jogo exclusivamente numérico.
- Não existem placas, formatos de placas, resultados de placas ou compatibilidade operacional com o Joga Placas.
- O sistema possui quatro áreas: pública, jogador, cambista e administrador.
- As áreas de jogador, cambista e administrador têm permissões e funcionalidades próprias.
- A página pública de apresentação é a entrada padrão do domínio. Termos de uso e verificação de recibo são páginas públicas complementares.
- A autorização e a propriedade dos registros são verificadas no servidor.

## 2. Numeração e geração do bilhete

- Todo número do Super Sena possui exatamente seis algarismos, no intervalo de `000000` a `999999`.
- Zeros à esquerda são significativos e devem ser preservados em armazenamento, processamento, exibição, impressão e consulta.
- O número do bilhete é gerado automaticamente pelo sistema. O jogador e o cambista não escolhem nem digitam o número.
- A geração e a validação ocorrem no servidor.
- Cada bilhete recebe um único número de seis algarismos e participa de uma única rodada.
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
- A comparação considera os algarismos finais do número do bilhete e do resultado da rodada, preservando os seis dígitos.
- Quando um bilhete satisfizer o critério de mais de uma categoria, será pago exclusivamente o prêmio da categoria de maior precisão.
- Não há acumulação de prêmios de categorias inferiores. O acerto de Sena, por exemplo, não soma também Quina, Milhar, Centena ou Dezena.
- Cada bilhete pode gerar, no máximo, uma premiação por rodada.

## 4. Valor do bilhete, divisão da aposta e multiplicadores

### 4.1 Preço fixo e rateio contábil

- Cada bilhete custa exatamente **R$ 5,00**.
- O preço é fixo e não pode ser alterado pelo jogador ou pelo cambista.
- Os R$ 5,00 correspondem a uma única aposta, dividida contabilmente em cinco partes iguais, uma para cada categoria premiada.
- Cada categoria recebe exatamente R$ 1,00 da aposta.
- Não existe sobra de centavos, parcela destinada à Unidade ou distribuição variável.

| Categoria | Valor destinado |
|---|---:|
| Dezena | R$ 1,00 |
| Centena | R$ 1,00 |
| Milhar | R$ 1,00 |
| Quina | R$ 1,00 |
| Sena | R$ 1,00 |
| **Total** | **R$ 5,00** |

### 4.2 Multiplicadores e valor de referência do prêmio

| Categoria | Base da categoria | Multiplicador | Prêmio correspondente |
|---|---:|---:|---:|
| Dezena | R$ 1,00 | 10× | R$ 10,00 |
| Centena | R$ 1,00 | 100× | R$ 100,00 |
| Milhar | R$ 1,00 | 1.000× | R$ 1.000,00 |
| Quina | R$ 1,00 | 10.000× | R$ 10.000,00 |
| Sena | R$ 1,00 | 100.000× | R$ 100.000,00 |

O prêmio de um bilhete é calculado aplicando-se somente o multiplicador da categoria de maior precisão acertada à parcela de R$ 1,00 destinada àquela categoria. Não somar valores de categorias inferiores.

Todos os valores monetários devem ser representados e calculados em centavos inteiros. A configuração de preço, divisão e multiplicadores aplicada a um bilhete deve ser registrada em snapshot imutável, utilizado na apuração e na conferência do prêmio. Alterações futuras de configuração não podem recalcular bilhetes já confirmados.

## 5. Vendas e operações

- Cada operação de venda corresponde a exatamente um bilhete.
- Cada bilhete recebe um único número de seis algarismos gerado automaticamente pelo servidor.
- Cada bilhete participa de uma única rodada.
- Para realizar outra jogada, o jogador ou cambista deve iniciar uma nova operação independente.
- Não existe compra de vários bilhetes na mesma operação.
- Não existem carrinho, seleção de quantidade de bilhetes, quantidade de jogadas, repetição automática ou contratação de múltiplas rodadas em uma mesma operação.
- Cada bilhete possui seu próprio registro de venda, pagamento, número, rodada, recibo e eventual premiação.
- O servidor valida o valor fixo, a geração do número e os dados da operação. O total de uma operação é sempre R$ 5,00.
- A intenção de compra e o registro definitivo devem preservar o snapshot das regras aplicadas ao bilhete.

## 6. Rodadas, sorteio e apuração

- Cada rodada possui um único resultado numérico de seis algarismos.
- O agendador deve manter a programação de sorteios para uma janela operacional contínua de **24 horas**, com um sorteio a cada **15 minutos**, totalizando **96 sorteios por dia**.
- A programação deve ser contínua e antecipada; o sistema deve repor horários ausentes para manter a janela de 24 horas. A transição entre sorteios não pode interromper a alocação de bilhetes.
- Fuso operacional: UTC−03:00 (`Etc/GMT+3`).
- O sistema seleciona automaticamente a rodada válida para o bilhete. Jogador e cambista não escolhem códigos nem horários de rodadas.
- O fechamento da rodada, a realização do sorteio e a apuração são etapas distintas.
- O sorteio deve ser uniforme no intervalo de `000000` a `999999`, preservando zeros à esquerda.
- Rodadas fechadas ou sorteadas não podem receber participações retroativas.
- Cada bilhete é vinculado a uma única rodada; não pode ser replicado para rodadas seguintes.
- A apuração considera somente bilhetes com participação confirmada e utiliza o snapshot de regras registrado no bilhete.
- Não declarar um bilhete como não premiado antes da publicação do resultado e da apuração oficial.
- Créditos ou registros de prêmios devem ser transacionais e idempotentes.

## 7. Formas de pagamento e confirmação

São aceitas exclusivamente duas formas de pagamento: **Pix** e **dinheiro em espécie**. Não há pagamento por carteira, cartão, NFC ou qualquer outra modalidade nesta especificação.

### 7.1 Pix

- A cobrança de cada bilhete é sempre de **R$ 5,00**.
- O bilhete só tem participação confirmada depois da confirmação efetiva do pagamento.
- QR Code Pix não é recibo nem prova suficiente de pagamento.
- A confirmação deve validar autenticamente o estado e os dados da cobrança junto ao provedor de pagamento.
- Webhook, consulta de status e reconciliação devem convergir para um único processo central, transacional e idempotente.
- Notificações repetidas, atrasadas ou fora de ordem não podem duplicar pagamento, bilhete, participação, recibo, comissão ou prêmio.
- Enquanto o pagamento não estiver efetivamente confirmado, a operação permanece pendente e não gera participação válida nem recibo oficial.

### 7.2 Dinheiro em espécie

- No fluxo de cambista, o cliente entrega exatamente **R$ 5,00** em dinheiro ao cambista.
- O cambista registra a venda como recebida em dinheiro e o sistema confirma a emissão do bilhete conforme o fluxo operacional.
- O valor recebido em espécie permanece no caixa do cambista até o fechamento do período.
- Cada venda deve permanecer rastreável no registro da compra, com cambista, operação, bilhete, rodada, recibo, valor e modalidade de pagamento.
- **Não criar débito individual ou acumulado das vendas em espécie na carteira/ledger do cambista.** A obrigação de repasse é apurada no fechamento, por meio de cobrança própria.
- A venda em dinheiro não pode ser confundida com venda Pix nem gerar confirmação de Pix.

### 7.3 Emissão, alocação e recibo

- Uma operação Pix pendente não recebe participação válida nem recibo oficial antes da confirmação financeira.
- Após a confirmação do Pix, o sistema conclui a emissão do bilhete e o vincula automaticamente a uma rodada futura válida.
- No fluxo de dinheiro, o recebimento, o registro da venda, a emissão e o vínculo com a rodada devem ser consistentes e protegidos contra duplicidade.
- Se não houver rodada válida no instante da confirmação, a operação e o recebimento permanecem registrados em estado pendente de alocação para tratamento automático posterior. Não descartar uma venda já recebida nem emitir recibo oficial antes da conclusão da alocação.
- Conflitos de concorrência exigem retry transacional limitado, com nova validação do horário e da rodada disponível.
- O recibo oficial possui código único `SQ-` e QR Code interno de consulta. Só fica disponível depois que o pagamento estiver confirmado e o bilhete estiver vinculado à rodada.
- A consulta pública do QR Code lê os dados oficiais do servidor e considera somente bilhetes confirmados.
- O recibo imprimível de venda realizada por cambista só fica disponível após a confirmação do pagamento e a conclusão da alocação.

### 7.4 Título de Capitalização impresso

- A impressão do Super Sena seguirá o mesmo padrão visual institucional do Pix Prêmio: fundo preto, moldura fina arredondada, QR Code central, instruções de consulta e identificação da mantenedora no rodapé.
- O cabeçalho deve identificar o produto como **SUPER SENA**, seguido de **TÍTULO DE CAPITALIZAÇÃO**. Não usar “APE” como nome principal do produto.
- No Super Sena, imprimir somente o campo **Nº DA SORTE**, correspondente ao número individual de seis algarismos do bilhete.
- **Não imprimir Nº DO GRUPO** no título do Super Sena, pois o produto não utiliza grupo.
- O rodapé deve exibir **APE — Assessoria de Promoção e Eventos**, como mantenedora/plataforma responsável.
- O QR Code é o código interno do título para consulta/autenticação do bilhete; não confundir com QR Code de cobrança Pix.
- O modelo de Pix Prêmio serve como referência visual; adaptar os campos e a identificação do produto às regras específicas do Super Sena.

## 8. Comissão dos cambistas

- A comissão do cambista é fixa em **20% da arrecadação bruta de todas as vendas confirmadas atribuídas a ele**, abrangendo vendas em dinheiro e Pix.
- Para cada bilhete de R$ 5,00 vendido pelo cambista, a comissão correspondente é de **R$ 1,00**.
- Não existem condições variáveis de comissão por fornecimento de material. Remover a regra antiga de 10%/20% e os campos de configuração exclusivos dessa regra (incluindo `suppliesMaterial` e taxa configurável, quando aplicáveis), preservando os dados históricos.
- A comissão é calculada em centavos inteiros e registrada de forma transacional e idempotente.
- A comissão é apurada separadamente do valor devido pelas vendas em dinheiro. **Não descontar nem compensar comissão na cobrança de repasse.**
- A comissão não fica disponível para saque antes da quitação integral da cobrança do fechamento correspondente.
- Após a quitação, creditar uma única vez a comissão devida na carteira digital própria do cambista, liberando o valor para saque via Pix.
- Não aplicar ao Super Sena os percentuais de distribuição ou regras financeiras do Pix Prêmio.

## 9. Fechamento, repasse do cambista e carteira digital

O acerto financeiro do Super Sena é independente do Pix Prêmio. O dinheiro recebido dos clientes em vendas `CASH` permanece no caixa do cambista até o fechamento. A comissão é apurada separadamente e não reduz o valor a repassar.

### 9.1 Fechamento automático a cada 24 horas, às 18h

- O sistema executa automaticamente o fechamento do caixa de cada cambista **a cada 24 horas, às 18h**, considerando o ciclo de 24 horas encerrado naquele horário e usando o horário de Brasília (`America/Sao_Paulo`, atualmente UTC−03:00).
- O processo é individual por cambista/login. Não agrupar vendas ou cobranças de cambistas diferentes.
- Aproveitar a infraestrutura existente de `CashierSettlement`, incluindo apuração, prévia/revalidação quando aplicável, snapshot imutável, controles de concorrência e proteção contra execução duplicada.
- Apurar e congelar, por cambista/login e período, no mínimo: total bruto de vendas em dinheiro (`CASH`), total de vendas Pix, arrecadação bruta elegível, comissão de 20% e demais totais necessários à conciliação.
- Gerar automaticamente uma **cobrança Pix individual** para o cambista, pelo valor bruto integral das vendas `CASH` do período. O valor da cobrança não pode ser reduzido pela comissão.
- A cobrança deve possuir QR Code, valor exato em centavos, identificador único e vínculo inequívoco com o cambista e o fechamento.
- A comissão de 20% é calculada separadamente sobre a arrecadação bruta elegível das vendas confirmadas do cambista (CASH e Pix). Ela não é abatida da cobrança.
- Após gerar a cobrança, bloquear automaticamente novas emissões do Super Sena para aquele login até a quitação integral.
- A execução automática deve ser resiliente a indisponibilidade, reinicialização e reprocessamento: não pode perder o fechamento das 18h nem criar fechamento ou cobrança duplicados. Registrar falhas e permitir recuperação auditável pelo Administrador Geral.

### 9.2 Quitação automática por Pix

- O provedor de recebimento Pix permanece sendo o **Mercado Pago**, por enquanto.
- O sistema deve reconhecer automaticamente a confirmação efetiva da cobrança pelo Mercado Pago, por webhook validado e/ou consulta confiável de status e reconciliação.
- Após a confirmação, sem intervenção manual, marcar a cobrança e o fechamento como quitados, registrar a quitação, creditar uma única vez a comissão de 20% na carteira digital do cambista, liberar o saldo para saque via Pix e desbloquear o Super Sena para aquele login.
- A atualização do fechamento, o crédito da comissão e o desbloqueio devem ocorrer de forma consistente, transacional e idempotente.
- Webhooks repetidos, atrasados ou reprocessados, assim como consultas concorrentes, não podem duplicar a quitação, o crédito da comissão ou a liberação.
- Se o provedor confirmar o pagamento e ocorrer falha interna, o sistema deve reconciliar e concluir automaticamente o processamento sem exigir intervenção manual, mantendo trilha de auditoria.

### 9.3 Recebimento presencial em espécie e processamento manual

- Quando o cambista pagar presencialmente em dinheiro diretamente à administração, o **Administrador Geral** deve acionar um botão/ação de confirmação de recebimento no painel administrativo.
- A ação deve identificar o cambista e a cobrança/fechamento correspondente, exigir confirmação do valor integral recebido e registrar o administrador responsável, data, hora, valor, cambista, fechamento e observação/referência.
- Após o administrador confirmar o recebimento integral, o sistema executa automaticamente todo o restante do processo: marcar cobrança e fechamento como quitados, creditar uma única vez a comissão de 20% na carteira digital, liberar o saldo para saque via Pix e desbloquear o Super Sena para aquele login.
- O botão administrativo é necessário somente para confirmar o recebimento presencial em espécie. A apuração, o crédito da comissão e o desbloqueio subsequentes são automáticos.
- A baixa deve ser integral, atômica, auditável e idempotente. Não permitir baixa parcial nem crédito duplicado.

### 9.4 Bloqueio independente por produto e por login

- A pendência do fechamento bloqueia somente o produto **Super Sena** para o login do cambista.
- O bloqueio acompanha a identidade/login, não uma maquininha específica: todas as maquininhas e sessões vinculadas ao mesmo login devem bloquear novas emissões do Super Sena.
- O Pix Prêmio continua disponível se estiver regular. Uma pendência financeira do Pix Prêmio, por sua vez, deve bloquear somente o Pix Prêmio.
- Os dois produtos mantêm controles financeiros, cobranças, carteiras e estados de bloqueio independentes.
- O bloqueio deve ser validado obrigatoriamente no backend em toda rota/caso de uso que emita bilhete. Ocultar ou desabilitar botão na interface não é suficiente.

### 9.5 Carteira digital e histórico

- A carteira digital do cambista recebe créditos de comissão de 20% somente após a quitação integral do fechamento correspondente.
- O saldo de comissão creditado fica disponível para solicitação de saque via Pix, sujeito a controles de disponibilidade, autenticação, idempotência e auditoria.
- Não lançar vendas `CASH` como débitos na carteira, não acumular obrigação como saldo negativo e não compensar comissão contra o valor bruto devido.
- Preservar o histórico de vendas, fechamentos, cobranças, quitações, baixas manuais, créditos de comissão e saques.

### 9.6 Integridade e não duplicidade

- A cobrança pertence a um único cambista e a um único fechamento; nunca compartilhar cobranças entre cambistas.
- Pagamento Pix e baixa manual devem convergir para uma única rotina transacional de quitação.
- A quitação, o crédito da comissão e a remoção do bloqueio devem ser protegidos por chaves de idempotência e restrições de unicidade.
- A cobrança corresponde ao total bruto CASH do fechamento, e a comissão corresponde a 20% da arrecadação bruta elegível CASH + Pix. São valores distintos e não compensáveis.
- Preservar registros históricos de acertos antigos, mas não reutilizar o modelo revogado de débito em carteira para novas vendas ou fechamentos.

## 10. Resultados, prêmios e recibos

- Os estados do sistema devem distinguir rodada aguardando sorteio, resultado publicado, bilhete premiado e bilhete não premiado.
- A apuração considera somente bilhetes confirmados e usa os snapshots de regras registrados na venda.
- Cada bilhete pode receber somente a premiação da categoria de maior precisão acertada, sem acumulação.
- Créditos e baixas de prêmios devem ser transacionais e idempotentes.
- Todo prêmio, inclusive de bilhete vendido por cambista, é solicitado pelo ganhador mediante leitura do QR Code do bilhete e informação de sua chave Pix. Não existe pagamento de prêmio em espécie pelo cambista.
- Para prêmios acima de **R$ 1.000,00**, aplicar taxa total de **10%**, composta por 5% de taxa de transação bancária e 5% de taxa administrativa. Não aplicar desconto geral aos prêmios de até R$ 1.000,00.
- A solicitação, validação, cálculo da taxa e liberação do pagamento devem ser auditáveis e idempotentes; informar o valor líquido ao ganhador antes da confirmação.
- O recibo e a consulta pública devem refletir o estado oficial do bilhete e do prêmio, sem expor dados pessoais desnecessários.

## 11. Segurança, auditoria e integridade

- Autorização e propriedade dos registros são verificadas no servidor.
- O número do bilhete, o preço, a modalidade de pagamento, a rodada e os cálculos financeiros não podem ser definidos ou alterados livremente pelo cliente.
- Eventos financeiros, alterações administrativas, confirmações de pagamento, comissões, obrigações e reconciliações devem ser auditáveis.
- Operações financeiras e de emissão devem ser transacionais e idempotentes.
- Webhooks e retentativas não podem gerar duplicidade de bilhetes, pagamentos, participações, recibos, comissões, obrigações, baixas ou prêmios.
- Não expor segredos em código, documentação ou logs.
- Não importar usuários, apostas, vendas, sorteios, resultados, prêmios, saldos ou comissões de outro sistema.
- Esta especificação define o comportamento esperado; não prova que cada requisito esteja implementado ou testado. Antes de qualquer alteração de código, o estado implementado deve ser verificado nos módulos, rotas, modelos e testes existentes.

## 12. Pendências para definição

As regras comerciais e operacionais já confirmadas foram incorporadas às seções correspondentes. Permanecem em aberto apenas os pontos abaixo:

1. **Falha ou indisponibilidade de rodadas:** definir o procedimento operacional e administrativo quando o pagamento já foi recebido, mas a alocação do bilhete não consegue ser concluída. A venda e o pagamento devem permanecer registrados; não descartar a operação nem emitir recibo definitivo antes da alocação.
2. **Saldo divergente na quitação manual:** definir o procedimento quando o valor entregue pelo cambista não corresponder ao valor integral da cobrança. Não permitir baixa parcial.
3. **Períodos e relatórios financeiros:** definir filtros, períodos de consulta e retenção dos históricos, sem apagar registros contábeis.

### Regras já definidas — não são pendências

- Provedor de recebimento Pix: Mercado Pago, por enquanto.
- Sorteios a cada 15 minutos, durante 24 horas: 96 sorteios por dia.
- Números repetidos em bilhetes diferentes da mesma rodada são permitidos.
- Fechamento automático e individual do caixa de cada cambista todos os dias às 18h, referente ao ciclo de 24 horas.
- A cobrança Pix de repasse corresponde ao valor bruto integral das vendas em dinheiro, sem desconto da comissão.
- Pagamento da cobrança por Pix: reconhecimento automático e, após confirmação, quitação, crédito da comissão na carteira e desbloqueio do Super Sena.
- Pagamento presencial em espécie: o Administrador Geral confirma o recebimento por botão; depois disso, o sistema executa automaticamente a quitação, o crédito da comissão e o desbloqueio.
- Comissão fixa de 20% sobre a arrecadação bruta elegível em dinheiro e Pix, creditada somente após a quitação do fechamento.
- Bloqueio do Super Sena por login/cambista, abrangendo todas as maquininhas, sem bloquear o Pix Prêmio.

## 13. Identidade institucional e portfólio

- A mantenedora da plataforma é **APE — Assessoria de Promoção e Eventos**.
- Os produtos atuais da plataforma são **Pix Prêmio** e **Super Sena**.
- APE é a identidade institucional da plataforma e deve aparecer no rodapé dos títulos/recibos; o cabeçalho deve identificar o produto específico.

## 14. Manutenção da especificação

- Esta é a especificação de trabalho para o Super Sena na nova plataforma.
- Alterações futuras de regras comerciais ou financeiras devem ser aprovadas e refletidas neste documento e nos testes correspondentes.
- O manual técnico deve refletir a implementação real, incluindo modelos de dados, estados, APIs, agendador, pagamentos, carteira, comissões, auditoria e procedimentos de recuperação.
- A cópia em `docs/originais/SUPER_SENA.md` deve permanecer preservada como referência da especificação recebida do repositório original.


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
