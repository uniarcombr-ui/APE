# Interface oficial da maquininha APE

**Status:** decisão oficial do produto — 2026-12-28  
**Aplicação:** APK Android nativo da APE  
**Branch de implementação:** `feature/meu-vale-pix-desenvolvimento`  
**Repositório:** `uniarcombr-ui/APE`

Esta especificação substitui a navegação anterior da maquininha. A implementação deve respeitar os fluxos de negócio e segurança já existentes no backend, sem recriar pagamentos ou confirmações no APK.

## 1. Princípio de interface

O APK deve ser extremamente simples: poucas ações, navegação direta e nenhuma informação comercial ou explicação desnecessária. A interface operacional deve apresentar somente os controles necessários para o cambista executar a venda.

## 2. Tela principal

Exibir somente a identificação APE e três botões:

1. **SUPER SENA**
2. **PIX PRÊMIO**
3. **MENU DO CAMBISTA**

Não exibir cards informativos, indicadores, textos promocionais, instruções comerciais ou atalhos adicionais nessa tela.

## 3. Tela de cada produto

Ao selecionar **SUPER SENA**, exibir somente:

- **PIX**
- **DINHEIRO**
- **VOLTAR**

Ao selecionar **PIX PRÊMIO**, exibir somente:

- **PIX**
- **DINHEIRO**
- **VOLTAR**

O botão **VOLTAR** retorna à tela principal. Todas as telas internas devem oferecer retorno explícito; o botão físico/gestual Voltar do Android também deve respeitar a pilha de navegação interna, sem encerrar ou abandonar indevidamente a área operacional.

## 4. Fluxos de pagamento

Os dois produtos têm fluxos financeiros independentes. Não compartilhar identificadores operacionais, estados de pagamento, cobranças, confirmações ou emissão de títulos entre Super Sena e Pix Prêmio.

| Ação | Comportamento obrigatório |
|---|---|
| PIX | Solicitar/criar a cobrança no backend e exibir o QR Code retornado pelo servidor. |
| Confirmação Pix | Somente webhook validado no servidor pode confirmar o pagamento. |
| QR Code exibido/lido | Nunca constitui confirmação de pagamento. |
| Webhook confirmado | Liberar a emissão do Título de Capitalização correspondente à operação confirmada. |
| DINHEIRO | Solicitar confirmação explícita de que o valor foi recebido. |
| Confirmar e emitir | Registrar a venda em operação idempotente e liberar o título somente após a confirmação do recebimento em dinheiro. |
| Imprimir | Disponibilizar somente depois da emissão bem-sucedida do título. |

O APK não pode marcar pagamento Pix como confirmado, inferir confirmação por temporizador, retorno visual, leitura de QR Code ou resposta do aplicativo bancário. A autoridade de confirmação é exclusivamente o backend após validar o webhook do provedor.

A confirmação em dinheiro deve ser uma ação explícita do operador, autenticada e registrada no servidor, com proteção contra duplo toque/reenvio.

## 5. Títulos e impressão

- Cada produto possui seu próprio renderizador de Título de Capitalização.
- O conteúdo do título deve vir de dados oficiais retornados pelo backend após a emissão.
- O APK não inventa número, valor, estado de pagamento, dados de sorteio ou identificador do título.
- A ação de imprimir fica indisponível até o servidor confirmar a emissão.
- Falha de impressão não desfaz venda, cobrança, pagamento ou emissão.
- Reimpressão, quando permitida, não cria uma nova venda nem um novo título.

## 6. Login único

- Manter uma única autenticação do cambista para acessar os três botões.
- A navegação entre Super Sena, Pix Prêmio e Menu do Cambista não deve exigir novo login.
- O servidor continua responsável pela sessão, autenticação, autorização e validação do perfil CASHIER.
- Não armazenar credenciais ou segredos de provedores de pagamento no APK.

## 7. Menu do cambista

O botão **MENU DO CAMBISTA** abre a área financeira e operacional do cambista. Essa área contempla:

- carteira;
- comissões;
- fechamentos;
- cobranças;
- pagamentos;
- histórico.

A área deve usar as APIs e permissões existentes no servidor. Não criar saldos ou cálculos financeiros locais como fonte oficial. Os dados apresentados devem ser retornados pelo backend e permanecer segregados por produto quando aplicável.

## 8. Impressora Bluetooth

- O pareamento da impressora deve ocorrer uma única vez nas configurações Bluetooth do Android.
- O APK deve permitir selecionar uma impressora já pareada e persistir a seleção.
- Nas próximas aberturas, tentar reconectar à impressora salva sem repetir o fluxo de pareamento nem interromper o login.
- Se a impressora estiver indisponível, informar o estado de forma objetiva e permitir reconexão/seleção manual.
- Preservar Bluetooth Classic SPP e o pipeline ESC/POS nativo já existente.
- Não duplicar ou substituir os renderizadores próprios de cada produto por um renderizador genérico.

## 9. Arquitetura e limites de responsabilidade

**APK Android:** navegação, apresentação dos três destinos, estado visual das telas, confirmação explícita de recebimento em dinheiro, integração com impressão nativa e tratamento de voltar.

**Backend:** autenticação/sessão, autorização, criação de cobranças, validação de webhooks, confirmação financeira, idempotência, registro da venda, emissão dos títulos, carteira/comissões/fechamentos e histórico.

O APK deve consumir os contratos e endpoints reais do backend. Não criar simulações de pagamento nem liberar emissão com base apenas em estado mantido no dispositivo.

## 10. Ordem obrigatória de implementação

1. Auditar a navegação atual do APK, as rotas CASHIER permitidas e as telas/endpoints existentes para Super Sena, Pix Prêmio e Menu do Cambista.
2. Implementar a estrutura de navegação: tela principal com três botões, telas de produto com PIX/DINHEIRO/VOLTAR e destino do Menu do Cambista.
3. Manter login único e restringir toda a navegação ao domínio e às rotas autorizadas da operação.
4. Conectar PIX e DINHEIRO aos fluxos reais e independentes de cada produto, sem misturar pagamentos ou estados.
5. Validar que webhook Pix é a única confirmação de pagamento Pix e que dinheiro exige confirmação explícita no servidor.
6. Conectar a emissão aos renderizadores próprios dos títulos e habilitar impressão somente após emissão.
7. Integrar o Menu do Cambista com carteira, comissões, fechamentos, cobranças, pagamentos e histórico.
8. Validar persistência/reconexão Bluetooth e a navegação Voltar em todas as telas.
9. Executar testes automatizados, typecheck/build Android e testes físicos com a maquininha e impressora.

## 11. Critérios de aceite

- [ ] A tela inicial apresenta APE e exatamente três botões: SUPER SENA, PIX PRÊMIO e MENU DO CAMBISTA.
- [ ] Cada produto apresenta exatamente PIX, DINHEIRO e VOLTAR como ações principais.
- [ ] Voltar funciona em todas as telas internas.
- [ ] Ao chegar à tela principal, o botão Voltar do Android não retorna ao login nem sai da área operacional.
- [ ] Um único login permite navegar entre os três destinos.
- [ ] Pix só confirma por webhook validado no servidor.
- [ ] Exibir ou ler QR Code nunca confirma pagamento.
- [ ] Dinheiro exige confirmação explícita do recebimento.
- [ ] Venda e emissão são idempotentes e não duplicam por reenvio/toque repetido.
- [ ] Cada produto usa seu próprio fluxo financeiro e renderizador de título.
- [ ] Imprimir só aparece/habilita após emissão.
- [ ] Menu do Cambista apresenta carteira, comissões, fechamentos, cobranças, pagamentos e histórico.
- [ ] Impressora pareada/selecionada é persistida e reconectada sem novo pareamento.
- [ ] Nenhuma tela adiciona textos comerciais ou explicativos desnecessários.

## 12. Compatibilidade com a implementação existente

O APK atual é Android nativo Kotlin com WebView, `MainActivity`, `BluetoothPrinterManager` e renderizadores de impressão específicos. A implementação deve evoluir essa base, preservando os fluxos de impressão existentes e auditando as rotas antes de ampliar a allowlist do WebView.

A navegação atual limitada a `/cashier-app-login`, `/cashier?app=1` e `/change-password?app=1` não representa a nova navegação oficial por si só. As novas rotas devem ser definidas após localizar e validar as páginas e APIs reais; não liberar caminhos genéricos nem abrir o site inteiro dentro do APK.

A branch `main` deve permanecer intacta. Não fazer deploy, executar operações financeiras reais ou publicar APK sem autorização expressa.

## 13. Auditoria de integração — estado encontrado na branch

Na auditoria das rotas da branch em 2026-12-28, foram encontrados os endpoints operacionais existentes de autenticação CASHIER, cupons/pagamentos e operação de eventos. Não foram localizadas rotas dedicadas para o novo fluxo de venda/emissão do Super Sena, para o novo fluxo de compra/emissão do Pix Prêmio nem uma API consolidada do Menu do Cambista que entregue carteira, comissões, fechamentos, cobranças, pagamentos e histórico.

Consequências obrigatórias:

- Não conectar o botão Pix Prêmio ao endpoint legado de emissão de cupom como se fosse o novo fluxo de Título de Capitalização.
- Não simular pagamento, confirmação, venda, título, comissão, saldo ou fechamento no frontend.
- Não criar endpoints improvisados no APK ou armazenar estado financeiro como fonte de verdade no dispositivo.
- Manter a navegação visual e a pilha de voltar implementadas enquanto os contratos reais são auditados/definidos.
- Antes de habilitar cada ação de pagamento, implementar/auditar o serviço e a rota autenticada do respectivo produto, com webhook validado, idempotência, registro financeiro e emissão transacional no servidor.
- Antes de habilitar cada seção do Menu do Cambista, localizar ou implementar os endpoints de leitura/ação correspondentes, com autorização CASHIER e escopo do próprio cambista.

**Estado da entrega:** estrutura de navegação inicial implementada; integração dos botões de pagamento e das seções financeiras permanece pendente de contratos backend específicos. A ausência desses contratos é um bloqueio intencional contra a reutilização incorreta de fluxos antigos.


## 14. Histórico do Android na tela principal

A tela principal deve manter uma entrada sentinela no histórico do WebView. Ao pressionar Voltar no Android estando na tela principal, o APK permanece na área operacional; não deve retornar à tela de login nem sair para páginas externas. Ao pressionar Voltar dentro de um produto ou do Menu do Cambista, deve retornar à tela principal. A implementação mantém essa sentinela ao processar o evento `popstate`.
