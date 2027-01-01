## Premissa fundamental do projeto — leitura obrigatória

**Este produto faz parte da plataforma APE, que está sendo criada do zero. A plataforma nunca operou nem entrou em produção e será conectada a um banco de dados novo e vazio. Não existe histórico operacional anterior a importar ou preservar.**

**Não criar compatibilidade, snapshots, créditos, migrações de dados ou exceções para preservar operações antigas inexistentes.** Implementar somente as regras atuais aprovadas. Snapshots de regras mencionados neste documento são registros operacionais novos, criados para títulos e grupos emitidos depois da entrada em funcionamento da APE; não são dados históricos herdados nem justificam compatibilidade com sistemas anteriores.

---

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

## 7. Compra, emissão e impressão do título

Pagamento e confirmação seguem o fluxo único da APE descrito em `docs/INTEGRACAO_PRODUTOS_APE.md`: Pix pela integração de entrada vigente ou dinheiro recebido pelo cambista. QR Code de cobrança não confirma pagamento. O título só é emitido após confirmação válida do pagamento/recebimento.

Regras próprias do Super Sena:
- Cada operação emite um título com número da sorte de seis algarismos, de `000000` a `999999`, gerado pelo servidor.
- Cada título participa de uma única rodada. Se a alocação da rodada falhar temporariamente após o recebimento, a compra permanece registrada e a alocação é retomada sem cobrar ou emitir novamente.
- O título impresso identifica **SUPER SENA**, contém somente **Nº DA SORTE**, QR Code de consulta/autenticação e identificação da mantenedora no rodapé. Não imprimir número de grupo, pois o produto não utiliza grupos.
- O QR Code do título não é QR Code de cobrança.

## 8. Comissão, fechamento, carteira e saque

A comissão do cambista é **20%** nos dois produtos. Fechamento diário às 18h, cobrança única por cambista, quitação, bloqueio, carteira consolidada e saque seguem exatamente a estrutura comum definida em `docs/INTEGRACAO_PRODUTOS_APE.md`. Não criar comissão, fechamento, cobrança, carteira, saque, worker ou serviço financeiro exclusivo do Super Sena.

## 9. Apuração e pagamento dos prêmios

- Um sorteio numérico pode contemplar vários ganhadores, nas categorias dezena, centena, milhar, quina e sena.
- Cada título pode receber somente a premiação da categoria de maior precisão acertada, sem acumulação com categorias inferiores.
- O valor de cada prêmio é calculado pelos critérios, parcelas e multiplicadores próprios do Super Sena definidos nas seções 3 e 4 deste documento.
- O resgate é comum aos dois produtos: o ganhador lê o QR Code do Título de Capitalização, informa a chave Pix e solicita o pagamento na plataforma. O servidor valida o resultado, elegibilidade, prazo, valor e chave e solicita a transferência ao provedor de saída vigente, confirmando o prêmio somente após a confirmação canônica da transferência.
- Sobre **todo prêmio individual**, independentemente do valor, incidem 5% de taxa administrativa e 5% de taxa de transações bancárias, totalizando 10%, sem limite mínimo, faixa de isenção ou teto. As taxas são calculadas separadamente para cada ganhador, em centavos inteiros, e exibidas discriminadamente na tela de resgate antes da confirmação, conforme `docs/INTEGRACAO_PRODUTOS_APE.md`, seção 7.1. O valor líquido corresponde a 90% do prêmio bruto.
- Não existe pagamento de prêmio em espécie, mercadoria ou por fora da plataforma.

## 10. Segurança e integridade

Segurança, autorização, auditoria, idempotência, reconciliação de pagamentos e transferências e proteção contra duplicidade seguem a arquitetura comum da APE. O sorteio e o cálculo dos prêmios permanecem regras próprias do Super Sena; não duplicar controles de segurança ou serviços financeiros.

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
