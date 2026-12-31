# Especificação funcional — Pix Prêmio

**Status:** documento de trabalho atualizado com as decisões comerciais e operacionais informadas em 27/12/2026.  
**Produto:** Pix Prêmio. **Mantenedora da plataforma:** APE — Assessoria de Promoção e Eventos.  
**Documento original preservado:** `docs/originais/MEU_VALE_PIX.md`.  
**Referência de processo financeiro e de caixa:** `docs/SUPER_SENA.md`, especialmente as seções 7, 8 e 9.  
**Escopo:** este documento define somente as regras próprias do Pix Prêmio. Toda a estrutura geral da plataforma — pagamento de títulos, resgate via QR Code e chave Pix, transferências, carteira, comissão do cambista, fechamento, cobrança, segurança, administração e integrações — é compartilhada com o Super Sena e está definida em `docs/INTEGRACAO_PRODUTOS_APE.md`.

> Este documento registra regras funcionais e financeiras aprovadas. A configuração de provedores é provisória: Mercado Pago recebe os pagamentos/compra dos títulos; Asaas executa qualquer saque ou transferência de saída, incluindo pagamento do prêmio ao ganhador e saque da carteira consolidada do cambista. Essa divisão permanece até que seja escolhido um único provedor que atenda aos dois fluxos. A arquitetura deve permitir a substituição dos adaptadores sem alterar as regras de negócio. Não inverter os fluxos atuais nem tratar os fornecedores como definitivos.

## 1. Objetivo e natureza do produto

- O Pix Prêmio é um produto da plataforma APE em que o participante adquire um **Título de Capitalização**, no valor definido pela configuração global de preços do Administrador Geral (default inicial de R$ 5,00).
- A denominação operacional e impressa é **Título de Capitalização**. Não utilizar “cupom”, “bilhete” ou “comprovante” como nome do produto emitido ao participante: o documento é sempre um Título de Capitalização.
- O título participa de um grupo global. Quando o grupo é completado e fechado, ocorre o sorteio do grupo.
- Todo prêmio é em dinheiro e sacável exclusivamente dentro da plataforma, via Pix. O ganhador lê o QR Code do Título de Capitalização, informa sua chave Pix e solicita o resgate pelo fluxo da plataforma. Nenhum prêmio é entregue em espécie, em mercadoria ou por fora da plataforma.
- A distribuição do valor destinado ao prêmio deste produto segue a regra própria de 50% ganhador, 30% plataforma e 20% cambista. A comissão do cambista integra a estrutura comum da APE e é de 20%, como no Super Sena.
- O documento original em `docs/originais/MEU_VALE_PIX.md` deve permanecer intacto. Este documento é a especificação de trabalho.

## 2. Participações e distribuição do valor

Cada título confirmado usa o preço global vigente no momento da criação da compra. O default inicial é R$ 5,00; o Administrador Geral pode alterar o preço para novas compras. Títulos e compras já criados preservam o valor original. A distribuição econômica aprovada é:

| Destinação | Percentual | Valor de referência por título |
|---|---:|---:|
| Fundo destinado ao ganhador/prêmio | 50% | R$ 2,50 |
| Plataforma APE | 30% | R$ 1,50 |
| Cambista | 20% | 20% do preço efetivo do título |
| **Total** | **100%** | **valor configurado** |

- Os percentuais são próprios do Pix Prêmio.
- Não aplicar ao Pix Prêmio a regra do Super Sena, que possui somente comissão de 20% para o cambista e não utiliza a divisão 50%/30%/20%.
- 50% do preço efetivamente registrado em cada título é destinado ao fundo de premiação. O valor total do fundo do grupo é calculado a partir dos valores efetivos dos títulos que compõem aquele grupo; não presumir arrecadação fixa quando o preço for alterado.
- O ganhador tem até **7 dias corridos contados da publicação do resultado** para solicitar o resgate do prêmio, conforme o prazo geral adotado na plataforma. Após esse prazo, se o prêmio não for resgatado, o crédito expirado fica destinado à plataforma APE.
- Todos os cálculos monetários devem utilizar centavos inteiros.
- Cada título deve preservar um snapshot imutável do preço e da distribuição percentual vigentes no momento da emissão. Alterações futuras não recalculam títulos já emitidos.

## 3. Grupo global e sorteio

- Existe **uma única fila global** de títulos do Pix Prêmio, alimentada por todas as lojas/cambistas habilitados.
- Existe somente **um grupo global em formação por vez** para o Pix Prêmio.
- Cada grupo contém a quantidade de títulos confirmados registrada no snapshot `batchSize` do próprio grupo. O default inicial/histórico é **200 títulos**, mas o Administrador Geral pode configurar o tamanho global para os próximos grupos.
- O preço do título é o valor global vigente no momento da compra. A arrecadação-alvo depende do preço e do tamanho gravados no grupo; não há meta fixa de R$ 1.000,00.
- O grupo é completado exclusivamente por títulos cuja emissão tenha sido confirmada conforme as regras de pagamento da seção 4.
- Cada título do grupo recebe um número da sorte exclusivo dentro daquele grupo. Não pode haver número repetido no mesmo grupo.
- Ao completar a quantidade `batchSize` gravada no grupo, o grupo é fechado e o servidor realiza automaticamente **um único sorteio**, selecionando um dos números válidos daquele grupo. O resultado gera **um único ganhador** por grupo. O sorteio ocorre no fechamento do grupo, não por agenda horária independente.
- **O fechamento e o sorteio do grupo são independentes do fechamento financeiro do caixa dos cambistas.** O grupo é sorteado assim que atingir a quantidade de títulos registrada em seu snapshot `batchSize`, sem aguardar o horário diário das 18h, a quitação de cobranças ou a liberação financeira de qualquer cambista. O fechamento de caixa não fecha, adia, antecipa, cancela nem altera grupo ou sorteio.
- A seleção deve ser executada no servidor, sem escolha manual de número ou intervenção do operador, com registro auditável do grupo, conjunto elegível, método/versão do mecanismo aleatório, instante da execução, número sorteado e resultado.
- O único ganhador recebe integralmente o fundo de premiação do grupo completo, calculado pela soma de 50% do valor efetivamente registrado em cada título do grupo. O valor não é fixo: depende do preço de cada título e da quantidade `batchSize` gravada no snapshot do grupo.
- Depois do fechamento e sorteio, o sistema cria automaticamente o próximo grupo global, inicialmente vazio, para receber novas emissões.
- A fila e o grupo são globais: não criar filas ou grupos independentes por loja, cambista ou modalidade de pagamento.
- Cada título preserva sua loja, cambista/operador, modalidade de pagamento, sequência, grupo e dados de auditoria.
- A reserva de vagas e a vinculação de títulos devem ser atômicas e protegidas contra concorrência. Duas emissões simultâneas não podem ocupar a mesma posição, exceder o `batchSize` gravado no grupo ou perder/duplicar títulos.
- O fechamento, a apuração do fundo de premiação, a seleção e gravação do único ganhador e a criação do grupo seguinte devem ocorrer de forma transacional, consistente e idempotente.
- O tamanho do grupo é uma configuração global do Administrador Geral, aplicada somente a grupos futuros; não é configurável por loja. A quantidade de ganhadores permanece fixa em um.
- Os números da sorte serão sequenciais, únicos dentro do grupo e formatados com zeros à esquerda, mantendo largura fixa. A quantidade de dígitos deve comportar o tamanho configurado do grupo sem perda de zeros à esquerda.

## 4. Pagamento e condição para emissão do título

São aceitas duas modalidades de pagamento: **Pix via QR Code** e **dinheiro em espécie**.

### 4.1 Pagamento por Pix

- A operação gera uma cobrança Pix pelo preço global vigente e persistido na compra.
- A apresentação do QR Code ou a criação da cobrança não confirma o pagamento.
- A emissão definitiva do Título de Capitalização e sua entrada na fila/grupo ficam condicionadas à confirmação efetiva do pagamento.
- A cobrança Pix será criada pela API do **Mercado Pago** pelo valor persistido na compra. A confirmação deverá ocorrer por webhook autenticado e/ou consulta canônica à API do Mercado Pago, com reconciliação quando necessário. O sistema deve validar o identificador da cobrança, referência externa, valor exato registrado na compra, moeda BRL e estado efetivamente pago antes de emitir o título.
- O servidor deve validar a cobrança, valor, moeda, referência e estado efetivo do pagamento.
- Webhooks repetidos, atrasados ou fora de ordem não podem duplicar pagamento, título, posição na fila, participação, comissão ou registro financeiro.
- Enquanto o Pix não estiver confirmado, a operação permanece pendente e não gera título definitivo nem ocupa vaga no grupo. Se a cobrança não for paga e expirar, a operação é encerrada sem número da sorte; a vaga continua livre para outro comprador.

### 4.2 Pagamento em dinheiro

- O participante entrega em espécie o preço vigente do título, conforme valor calculado e validado pelo servidor.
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
- O pagamento do prêmio será realizado exclusivamente por transferência Pix pela **API do Asaas**. O ganhador lê o QR Code do título no próprio celular, informa sua chave Pix e confirma a solicitação. O servidor valida o título, o resultado, o prazo, o valor e a chave Pix; reserva o resgate de forma transacional/idempotente; solicita a transferência pela API do Asaas; e só marca o prêmio como pago após confirmação canônica do estado da transferência. Timeout ou resposta ambígua não autoriza repetir a transferência.
- Todo prêmio é resgatado exclusivamente pelo fluxo digital da plataforma, mediante QR Code do título e transferência Pix validada pelo servidor. Não existe entrega externa, pagamento em espécie ou premiação em mercadoria.
- A operação de resgate deve ser única, auditável, transacional e idempotente. Repetições, concorrência ou timeout não podem causar pagamento duplicado.
- O ganhador deve visualizar o valor do prêmio e as condições aplicáveis antes de confirmar a solicitação.
- O prazo de resgate é de até 7 dias corridos contados da publicação do resultado; após esse prazo, o crédito de prêmio não resgatado expira e fica destinado à plataforma APE.
- **Ressalva de implementação:** a expiração operacional e o registro de auditoria do valor vencido estão implementados; o lançamento contábil próprio da plataforma para reconhecer esse valor ainda está pendente de implementação e validação. Até a conclusão dessa etapa, o estado `EXPIRED` e o evento de auditoria não devem ser tratados como prova de crédito financeiro efetivado à APE.

## 6. Fechamento de caixa, repasse do cambista e bloqueio do produto

O processo de acerto do cambista no Pix Prêmio seguirá o mesmo fluxo operacional já especificado para o Super Sena, respeitando os percentuais próprios do Pix Prêmio. A referência de processo é a seção 9 de `docs/SUPER_SENA.md`.

### 6.1 Fechamento individual do cambista

- O fechamento é individual por cambista/login. Não agrupar vendas, obrigações ou cobranças de cambistas diferentes. Cada ciclo de acerto considera as vendas do respectivo período de 24 horas encerrado às 18h, horário de Brasília (`America/Sao_Paulo`).
- Reutilizar, quando tecnicamente compatível, a infraestrutura de fechamento existente (incluindo `CashierSettlement`), com apuração, prévia/revalidação, snapshot imutável, concorrência controlada e proteção contra duplicidade.
- O fechamento deve apurar separadamente as vendas Pix e as vendas em dinheiro, além da distribuição econômica do Pix Prêmio.
- O valor recebido em espécie permanece no caixa do cambista até o fechamento e deve ser repassado integralmente conforme a cobrança de acerto.
- A cobrança de repasse corresponde ao valor bruto integral das vendas em dinheiro do período. Não descontar dela a participação de 20% do cambista nem qualquer outra parcela.
- A participação do cambista (20%) é calculada separadamente sobre as vendas elegíveis confirmadas, de acordo com o snapshot de distribuição dos títulos. Não compensar esse crédito com a cobrança de dinheiro em espécie.
- A participação de 20% do cambista é lançada automaticamente na **carteira digital única do cambista** no próprio fechamento diário às 18h, junto com a apuração e geração da cobrança de repasse, independentemente da quitação posterior da cobrança. O lançamento fica identificado como originário do Pix Prêmio e bloqueado para saque até a quitação integral do acerto deste produto. A carteira e o saque são compartilhados com os demais produtos APE; os fechamentos, cobranças, apurações e estados de bloqueio permanecem independentes por produto.

### 6.2 Momento e geração da cobrança

- O fechamento automático do acerto do cambista ocorre a cada 24 horas, às **18h**, no horário de Brasília (`America/Sao_Paulo`, atualmente UTC−03:00), seguindo o mesmo mecanismo de fechamento, cobrança, bloqueio, quitação e desbloqueio do Super Sena.
- O fechamento é processado a cada 24 horas, às **18h**, separadamente por cambista/login. Cada cambista possui seu próprio ciclo de 24 horas; não agrupar cambistas nem fechar por grupo de títulos. O grupo global do Pix Prêmio continua sendo fechado ao completar o `batchSize` gravado no grupo, independentemente do horário do acerto financeiro.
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
- Registrar e manter auditável o histórico gerado pela própria APE desde sua implantação. Não importar histórico de plataformas, bancos de dados ou operações anteriores.
- Não lançar vendas em dinheiro como débitos na carteira do cambista nem criar saldo negativo para representar repasse. A carteira de comissão é única por cambista e acumula os créditos liberados de todos os produtos APE; cada lançamento preserva produto de origem, fechamento e cobrança relacionados. Valores ainda bloqueados não integram o saldo disponível para saque.
- Não permitir que a situação financeira de um cambista afete o fechamento, sorteio ou prêmio de outro cambista.

## 7. Áreas, permissões e responsabilidades

- **Administrador Geral:** administra lojas e cambistas, acompanha grupos, títulos, sorteios, prêmios, fechamentos, cobranças, quitações e bloqueios; confirma recebimentos presenciais integrais.
- **Administrador da Loja:** acompanha a operação e os registros da própria loja, conforme permissões da plataforma.
- **Cambista/operador:** emite títulos após recebimento confirmado, consulta suas vendas e fechamentos e realiza o acerto devido.
- **Participante/ganhador:** consulta o título e, se contemplado, solicita o recebimento do prêmio via Pix.
- Toda autorização, vínculo de loja, operador, título e prêmio é validada no servidor.

## 8. Segurança, auditoria e integridade

- O preço global configurável, a distribuição 50%/30%/20%, a modalidade de pagamento, o grupo e o estado do título são definidos/validados no servidor. Cada título preserva o preço efetivamente contratado.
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

## 10. Pontos técnicos ainda a detalhar — sem reabrir decisões aprovadas

1. **Largura exata da numeração:** validar que a máscara com zeros à esquerda comporta o maior tamanho de grupo configurável.
2. **Publicação do resultado:** definir apenas os detalhes de apresentação/publicação do resultado, mantendo o sorteio automático no servidor e seu registro auditável.
4. **Detalhes técnicos das integrações:** compra dos títulos via Mercado Pago; todas as transferências de saída via Asaas, incluindo prêmio ao ganhador e saque da carteira consolidada do cambista. Contas, credenciais, APIs, webhooks, variáveis de ambiente e reconciliação devem ser auditados na implementação, sem misturar os dois fluxos.
5. **Tratamento operacional de falha técnica:** definir procedimento administrativo quando ocorrer indisponibilidade durante confirmação, alocação ou execução do sorteio, sem invalidar pagamentos confirmados.

## 11. Regras aprovadas — resumo operacional

- Preço inicial padrão por título: R$ 5,00, configurável pelo Administrador Geral para novas compras.
- Distribuição econômica: 50% ganhador/prêmio, 30% plataforma e 20% cambista.
- Uma única fila global do Pix Prêmio.
- Um único grupo global em formação por vez.
- Tamanho do grupo configurável globalmente pelo Administrador Geral (default 200), com números da sorte distintos e sem repetição; a alteração vale para o próximo grupo, preservando o snapshot do grupo ativo.
- Um único sorteio automático pelo servidor por grupo fechado, selecionando um dos números válidos do grupo conforme o seu snapshot e gerando um único ganhador.
- Prazo de resgate de até 7 dias; após a expiração, o crédito não resgatado fica para a plataforma APE.
- Crédito dos 20% do cambista no fechamento automático das 18h, sem novo crédito na quitação.
- Prêmio do grupo: 50% da soma dos preços efetivamente registrados nos títulos daquele grupo.
- Pagamento do participante por Pix via QR Code ou dinheiro em espécie.
- Pix do participante só confirma por webhook validado/consulta confiável; dinheiro só confirma por ação manual do operador.
- Emissão de Título de Capitalização somente após confirmação do pagamento.
- Prêmio em dinheiro, resgatável via Pix pela leitura do QR Code e informação da chave Pix.
- Fechamento do acerto individual de cada cambista a cada 24 horas, às 18h; cobrança, bloqueio, quitação e desbloqueio seguem o fluxo do Super Sena, com os percentuais próprios do Pix Prêmio.
- **Configuração provisória:** Mercado Pago para recebimento das compras dos títulos; Asaas para todas as saídas/transferências, incluindo prêmios e saque da carteira do cambista. A escolha será revista quando houver um único provedor adequado aos dois fluxos. As integrações devem ser desacopladas das regras de negócio para permitir a substituição futura.

## 12. Manutenção desta especificação

- Este arquivo é a especificação de trabalho do Pix Prêmio.
- Novas decisões aprovadas devem ser incorporadas aqui, substituindo regras incompatíveis e registrando claramente o que permanece pendente.
- O documento original `docs/originais/MEU_VALE_PIX.md` deve permanecer preservado e não deve ser editado.
- A especificação do Super Sena é referência apenas para o processo operacional de fechamento/repasse/bloqueio/desbloqueio expressamente reutilizado aqui; suas regras comerciais não devem ser copiadas para o Pix Prêmio.

## Interface administrativa compacta do cambista

A administração do cambista deve ser uma tela única, compacta e predominantemente visual, sem textos explicativos longos. Pix Prêmio e Super Sena podem aparecer na mesma tela, em blocos pequenos e claramente separados.

No bloco do Pix Prêmio, exibir somente:
- total das vendas do fechamento;
- comissão do cambista, identificada como bloqueada enquanto o repasse estiver pendente;
- valor integral a repassar à plataforma;
- situação do fechamento/cobrança e botão para gerar/exibir o QR Code Pix de pagamento.

A comissão exibida durante a pendência é informativa e não reduz o valor integral a repassar. Após a confirmação efetiva da quitação pelo servidor, o crédito de comissão já lançado no fechamento é liberado na carteira única e fica imediatamente disponível para saque, sem gerar novo crédito.

Não misturar esses valores com os do Super Sena. O bloqueio e a cobrança permanecem próprios do Pix Prêmio.
