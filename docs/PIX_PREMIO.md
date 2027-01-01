## Premissa fundamental do projeto — leitura obrigatória

**Este produto faz parte da plataforma APE, que está sendo criada do zero. A plataforma nunca operou nem entrou em produção e será conectada a um banco de dados novo e vazio. Não existe histórico operacional anterior a importar ou preservar.**

**Não criar compatibilidade, snapshots, créditos, migrações de dados ou exceções para preservar operações antigas inexistentes.** Implementar somente as regras atuais aprovadas. Snapshots de regras mencionados neste documento são registros operacionais novos, criados para títulos e grupos emitidos depois da entrada em funcionamento da APE; não são dados históricos herdados nem justificam compatibilidade com sistemas anteriores.

---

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

- Existe **uma única fila global** de títulos do Pix Prêmio, alimentada por todas as vendas elegíveis dos Vendedores habilitados.
- Existe somente **um grupo global em formação por vez** para o Pix Prêmio.
- Cada grupo contém a quantidade de títulos confirmados registrada no snapshot `batchSize` do próprio grupo. O default inicial/histórico é **200 títulos**, mas o Administrador Geral pode configurar o tamanho global para os próximos grupos.
- O preço do título é o valor global vigente no momento da compra. A arrecadação-alvo depende do preço e do tamanho gravados no grupo; não há meta fixa de R$ 1.000,00.
- O grupo é completado exclusivamente por títulos cuja emissão tenha sido confirmada conforme as regras de pagamento da seção 4.
- Cada título do grupo recebe um número da sorte exclusivo dentro daquele grupo. Não pode haver número repetido no mesmo grupo.
- Ao completar a quantidade `batchSize` gravada no grupo, o grupo é fechado e o servidor realiza automaticamente **um único sorteio**, selecionando um dos números válidos daquele grupo. O resultado gera a quantidade de ganhadores registrada no snapshot do grupo, configurável pelo Administrador Geral. O sorteio ocorre no fechamento do grupo, não por agenda horária independente.
- **O fechamento e o sorteio do grupo são independentes do fechamento financeiro do caixa dos cambistas.** O grupo é sorteado assim que atingir a quantidade de títulos registrada em seu snapshot `batchSize`, sem aguardar o horário diário das 18h, a quitação de cobranças ou a liberação financeira de qualquer cambista. O fechamento de caixa não fecha, adia, antecipa, cancela nem altera grupo ou sorteio.
- A seleção deve ser executada no servidor, sem escolha manual de número ou intervenção do operador, com registro auditável do grupo, conjunto elegível, método/versão do mecanismo aleatório, instante da execução, número sorteado e resultado.
- O fundo de premiação do grupo completo corresponde a 50% da soma do valor efetivamente registrado em cada título. Esse fundo é dividido igualmente entre os ganhadores definidos no snapshot do grupo; por exemplo, com dois ganhadores, cada um recebe 25% da arrecadação total do grupo. O valor total do fundo continua sendo 50% da arrecadação, independentemente da quantidade de ganhadores. Exemplo com título de R$ 5,00: um grupo de 200 títulos arrecada R$ 1.000,00 e gera prêmio total de R$ 500,00 para um ganhador; um grupo de 400 títulos arrecada R$ 2.000,00 e gera prêmio total de R$ 1.000,00, dividido em R$ 500,00 para cada um dos dois ganhadores. Assim, o valor individual permanece igual nesse exemplo; apenas o total distribuído dobra porque a arrecadação do grupo dobrou. O valor não é fixo: depende do preço de cada título e da quantidade `batchSize` gravada no snapshot do grupo.
- Depois do fechamento e sorteio, o sistema cria automaticamente o próximo grupo global, inicialmente vazio, para receber novas emissões.
- A fila e o grupo são globais: não criar filas ou grupos independentes por Vendedor, maquininha ou modalidade de pagamento.
- Cada título preserva o Vendedor responsável pela venda, modalidade de pagamento, sequência, grupo e dados de auditoria. A origem é vinculada ao usuário Vendedor, nunca a loja ou maquininha.
- A reserva de vagas e a vinculação de títulos devem ser atômicas e protegidas contra concorrência. Duas emissões simultâneas não podem ocupar a mesma posição, exceder o `batchSize` gravado no grupo ou perder/duplicar títulos.
- O fechamento, a apuração do fundo de premiação, a seleção e gravação de todos os ganhadores distintos e a criação do grupo seguinte devem ocorrer de forma transacional, consistente e idempotente.
- O tamanho do grupo é uma configuração global do Administrador Geral, aplicada somente a grupos futuros; não é configurável por Vendedor ou maquininha. A quantidade de ganhadores é configurável por grupo, entre 1 e o tamanho do grupo.
- Os números da sorte serão sequenciais, únicos dentro do grupo e formatados com zeros à esquerda, mantendo largura fixa. A quantidade de dígitos deve comportar o tamanho configurado do grupo sem perda de zeros à esquerda.

## 4. Compra, pagamento e emissão do título

As formas de pagamento e a confirmação financeira seguem o fluxo único da APE descrito em `docs/INTEGRACAO_PRODUTOS_APE.md`: Pix pela integração de entrada vigente ou dinheiro recebido pelo cambista. A confirmação de Pix é sempre validada pelo servidor; QR Code de cobrança não confirma pagamento.

Regra própria do Pix Prêmio: somente após a compra ser confirmada, o servidor atribui o título ao grupo global e gera seu número da sorte sem repetição dentro daquele grupo. A emissão deve ser transacional e idempotente. A venda em dinheiro só pode ser emitida após confirmação do recebimento pelo operador.

O título impresso identifica **PIX PRÊMIO**, contém **Nº DO GRUPO** e **Nº DA SORTE**, QR Code de consulta/autenticação e identificação da mantenedora no rodapé. O QR Code do título não é QR Code de cobrança.

## 5. Apuração do prêmio e prazo de resgate

- Cada grupo fechado realiza um único sorteio e contempla a quantidade de ganhadores registrada no snapshot do grupo.
- Os ganhadores dividem igualmente o fundo de premiação, que corresponde a 50% da arrecadação do grupo; o restante da distribuição econômica permanece 30% para a plataforma APE e 20% para o cambista.
- Cada ganhador tem até **7 dias corridos contados da publicação do resultado** para solicitar o resgate. Após esse prazo, o direito ao prêmio expira e o valor fica destinado à APE, sujeito ao registro contábil próprio.
- A forma de resgate é comum aos dois produtos: leitura do QR Code do Título de Capitalização, informação da chave Pix, validação pelo servidor e transferência de saída pelo provedor vigente. Os detalhes técnicos e de segurança desse fluxo ficam exclusivamente em `docs/INTEGRACAO_PRODUTOS_APE.md`.

### 5.1 Taxas extraordinárias no resgate

O resgate de **todo prêmio individual**, independentemente do valor bruto, sofre desconto de 5% de taxa administrativa e 5% de taxa de transações bancárias, totalizando 10%. Não existe limite mínimo, faixa de isenção ou teto. O cálculo é feito individualmente por ganhador, em centavos inteiros, conforme `docs/INTEGRACAO_PRODUTOS_APE.md`, seção 7.1. Antes da confirmação, a tela do QR Code deve informar valor bruto, cada taxa, total descontado e valor líquido (90%). Exemplo: prêmio de R$ 5,00 gera R$ 0,25 de cada taxa e R$ 4,50 líquidos. As taxas incidem somente sobre o prêmio individual e não alteram a distribuição comercial 50% ganhador, 30% plataforma e 20% cambista.

## 6. Identificação e impressão do título

- O documento emitido é um **Título de Capitalização**.
- O título impresso segue o modelo visual aprovado: fundo preto, moldura fina arredondada, identificação do produto em destaque no topo como **PIX PRÊMIO**, subtítulo **TÍTULO DE CAPITALIZAÇÃO**, linha com **Nº DO GRUPO** e **Nº DA SORTE**, QR Code central, instrução de consulta e identificação institucional no rodapé.
- O campo **Nº DO GRUPO** identifica o grupo global; **Nº DA SORTE** identifica a numeração individual do título.
- O rodapé exibe **APE — Assessoria de Promoção e Eventos** como mantenedora. APE não substitui o nome comercial do produto no cabeçalho.

## 7. Regras comuns da plataforma

Autenticação, permissões, pagamento e confirmação de títulos, comissão de 20% do cambista, fechamento diário único às 18h, cobrança de repasse, carteira consolidada, saque, transferência de prêmios, segurança e auditoria são comuns aos dois produtos e devem ser implementados uma única vez, conforme `docs/INTEGRACAO_PRODUTOS_APE.md` e `ARCHITECTURE.md`. Este documento não cria fluxos financeiros próprios do Pix Prêmio.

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
- Tamanho do grupo e quantidade de ganhadores configuráveis globalmente pelo Administrador Geral (default 200 títulos e 1 ganhador), com números da sorte distintos e sem repetição; as alterações valem para o próximo grupo, preservando o snapshot do grupo ativo.
- Um único sorteio automático pelo servidor por grupo fechado, selecionando sem repetição a quantidade de ganhadores definida no snapshot.
- O fundo de premiação permanece em 50% da arrecadação total do grupo e é dividido igualmente entre os ganhadores. Com 2 ganhadores, cada um recebe metade do fundo (25% da arrecadação total).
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


## Identidade operacional do Vendedor — regra comum da plataforma

O Pix Prêmio não possui lojas, estabelecimentos, unidades ou cadastro de dispositivos. O Administrador Geral cria a conta do Vendedor. O mesmo login pode ser utilizado em várias maquininhas simultaneamente; todas as vendas e informações financeiras são atribuídas ao usuário Vendedor. Em qualquer maquininha autenticada, ele pode operar e consultar o próprio menu administrativo. A conta e seus dados não pertencem ao aparelho.
