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
- O agendador mantém até 48 rodadas futuras, com intervalos de 30 minutos, cobrindo aproximadamente as próximas 24 horas. Horários ausentes podem ser repostos para manter essa janela.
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
- O cambista registra a venda como recebida em dinheiro.
- Cada bilhete vendido em dinheiro gera uma obrigação individual de **R$ 5,00** para o cambista, a ser controlada na carteira financeira do cambista.
- O registro da venda em dinheiro, da obrigação financeira, da comissão e da emissão do bilhete deve ser consistente, transacional e idempotente.
- A venda em dinheiro não pode ser confundida com venda Pix nem gerar uma confirmação de Pix.

### 7.3 Emissão, alocação e recibo

- Uma operação Pix pendente não recebe participação válida nem recibo oficial antes da confirmação financeira.
- Após a confirmação do Pix, o sistema conclui a emissão do bilhete e o vincula automaticamente a uma rodada futura válida.
- No fluxo de dinheiro, o recebimento, o registro da obrigação, a comissão, a emissão e o vínculo com a rodada devem ser consistentes e protegidos contra duplicidade.
- Se não houver rodada válida no instante da confirmação, a operação e o recebimento permanecem registrados em estado pendente de alocação para tratamento automático posterior. Não descartar uma venda já recebida nem emitir recibo oficial antes da conclusão da alocação.
- Conflitos de concorrência exigem retry transacional limitado, com nova validação do horário e da rodada disponível.
- O recibo oficial possui código único `SQ-` e QR Code interno de consulta. Só fica disponível depois que o pagamento estiver confirmado e o bilhete estiver vinculado à rodada.
- A consulta pública do QR Code lê os dados oficiais do servidor e considera somente bilhetes confirmados.
- O recibo imprimível de venda realizada por cambista só fica disponível após a confirmação do pagamento e a conclusão da alocação.

## 8. Comissão dos cambistas

- A comissão do cambista corresponde a **20% da arrecadação bruta das vendas realizadas por ele**.
- Para cada bilhete vendido por R$ 5,00, a comissão correspondente é de **R$ 1,00**.
- A comissão deve ser registrada separadamente das obrigações financeiras geradas pelas vendas em dinheiro.
- A comissão é calculada em centavos inteiros e registrada de forma transacional e idempotente, sem duplicidade em retentativas ou reprocessamentos.
- A comissão não reduz nem substitui o débito individual de R$ 5,00 gerado por uma venda em dinheiro.
- A venda Pix gera a comissão correspondente, mas não gera obrigação de repasse em espécie pelo cambista.

## 9. Carteira financeira e acerto dos cambistas

A carteira financeira do cambista deve manter registros separados e auditáveis para vendas em dinheiro, vendas Pix, comissões e acertos.

### 9.1 Lançamentos por venda

- Cada venda em dinheiro gera um débito individual de **R$ 5,00** na carteira/controle financeiro do cambista, representando a obrigação de repasse à administração.
- Vendas por Pix são registradas separadamente e não geram obrigação de repasse em espécie pelo cambista.
- A comissão de R$ 1,00 por bilhete é registrada em lançamento próprio, separado da obrigação de R$ 5,00 da venda em dinheiro.
- Os lançamentos devem permitir rastrear cada valor até o bilhete e a operação de origem.

### 9.2 Consulta do saldo e histórico

A área financeira do cambista deve apresentar, de forma clara e separada:

- valor total vendido em dinheiro;
- valor total vendido por Pix;
- comissões acumuladas;
- valores já acertados com a administração;
- saldo pendente de repasse.

O histórico não deve apagar vendas, comissões ou acertos anteriores. Os valores exibidos devem ser derivados dos registros financeiros oficiais, e não de totais editáveis manualmente.

### 9.3 Recebimento e baixa do acerto

- Quando o cambista entregar o dinheiro à administração, o recebimento deverá ser registrado.
- A baixa só pode ser realizada depois da confirmação do recebimento efetivo pela administração.
- O acerto e a baixa são sempre integrais: não há pagamento parcial, baixa parcial ou redução parcial do saldo pendente.
- Cada baixa deve identificar o cambista, o administrador responsável, o valor, a data e o horário.
- O registro do recebimento e a baixa devem ser atômicos, auditáveis e idempotentes, impedindo dupla baixa por concorrência ou reenvio.
- A comissão deve permanecer identificada separadamente das obrigações das vendas em dinheiro durante a consulta e o acerto.

## 10. Resultados, prêmios e recibos

- Os estados do sistema devem distinguir rodada aguardando sorteio, resultado publicado, bilhete premiado e bilhete não premiado.
- A apuração considera somente bilhetes confirmados e usa os snapshots de regras registrados na venda.
- Cada bilhete pode receber somente a premiação da categoria de maior precisão acertada, sem acumulação.
- Créditos e baixas de prêmios devem ser transacionais e idempotentes.
- Bilhetes vendidos por cambistas sem conta de jogador seguem os canais de pagamento manual previstos nas regras operacionais do produto, desde que não contrariem as regras de apuração e de pagamento desta especificação.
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

Os itens abaixo não foram definidos pelas decisões recebidas nem podem ser determinados com segurança apenas pela especificação anterior. Não devem ser transformados em regras por suposição:

1. **Provedor Pix vigente:** confirmar se o Mercado Pago continua sendo o provedor oficial de cobrança Pix.
2. **Critério de seleção da rodada:** confirmar se, após a confirmação do pagamento, o bilhete deve entrar sempre na próxima rodada futura válida, conforme o comportamento anterior.
3. **Falha ou indisponibilidade de rodadas:** confirmar o procedimento operacional e administrativo quando o pagamento já foi recebido, mas a alocação do bilhete não consegue ser concluída.
4. **Geração de números:** definir se números podem se repetir em bilhetes diferentes da mesma rodada ou se deve existir uma restrição de unicidade.
5. **Momento de geração do número:** confirmar se o número é reservado na criação da intenção ou gerado somente quando o pagamento/recebimento é confirmado.
6. **Apuração de prêmios de bilhetes de cambistas:** confirmar se permanecem exatamente os canais operacionais descritos no documento de regras do produto (Pix pela administração ou dinheiro no próprio ponto de venda), bem como os controles de baixa correspondentes.
7. **Comissão em vendas Pix:** confirmar o momento em que a comissão é considerada adquirida e como é disponibilizada/compensada ao cambista.
8. **Acerto financeiro e comissão:** definir se a comissão é apenas informativa ou se poderá ser compensada no acerto das obrigações em dinheiro. Até essa definição, os lançamentos devem permanecer separados e não se deve presumir compensação.
9. **Saldo insuficiente ou divergente no acerto:** definir o procedimento administrativo quando o valor entregue não corresponder ao saldo pendente integral. A regra aprovada proíbe baixa parcial; não foi definido o tratamento operacional dessa divergência.
10. **Histórico e relatórios financeiros:** definir os períodos, filtros e retenção de consultas da carteira do cambista, sem apagar o histórico contábil.

## 13. Manutenção da especificação

- Esta é a especificação de trabalho para o Super Sena na nova plataforma.
- Alterações futuras de regras comerciais ou financeiras devem ser aprovadas e refletidas neste documento e nos testes correspondentes.
- O manual técnico deve refletir a implementação real, incluindo modelos de dados, estados, APIs, agendador, pagamentos, carteira, comissões, auditoria e procedimentos de recuperação.
- A cópia em `docs/originais/SUPER_SENA.md` deve permanecer preservada como referência da especificação recebida do repositório original.
