# APE — aplicativo Android da maquininha

O APK é exclusivo para a operação das maquininhas. A autenticação do cambista é única. Após o login CASHIER, a área operacional apresenta a navegação oficial definida em [docs/ANDROID-APK-OFFICIAL-NAVIGATION-APE.md](../docs/ANDROID-APK-OFFICIAL-NAVIGATION-APE.md).

## Interface oficial

A tela principal apresenta somente:

1. **SUPER SENA**
2. **PIX PREMIUM**
3. **MENU DO CAMBISTA**

Cada produto apresenta **PIX**, **DINHEIRO** e **VOLTAR**. O Menu do Cambista contempla carteira, comissões, fechamentos, cobranças, pagamentos e histórico.

O componente web CashierWorkspace contém o primeiro esqueleto de navegação. Nesta etapa, as escolhas de PIX/DINHEIRO e as seções do menu são somente estado de navegação visual; elas ainda não executam cobranças, confirmações, operações financeiras ou emissão. A conexão aos fluxos reais deve ocorrer depois da validação dos endpoints e contratos de cada produto.

## Isolamento da navegação

- O WebView não abre a página inicial do site.
- A navegação de documentos fica limitada à tela de login do operador da maquininha, à área do operador da maquininha em modo aplicativo e à alteração obrigatória de senha nesse mesmo modo.
- Links para a página inicial, áreas de consumidor, administração e outros caminhos são bloqueados dentro do APK.
- O bloqueio é somente de navegação de páginas. Requisições Fetch/XHR, APIs de operador da maquininha, autenticação, pagamentos, Pix, imagens e demais recursos do site continuam disponíveis no mesmo domínio.
- A tela de login e a área do operador da maquininha usam cabeçalho sem link para a página inicial.

## Impressão térmica

- O recibo/título oficial e seus dados são fornecidos pelo site; o APK não confirma pagamentos nem cria registros financeiros.
- O Android processa o JSON oficial em renderizadores nativos específicos e converte o bitmap para raster ESC/POS.
- O único caminho de impressão é: JSON oficial → renderizador próprio do produto → Bitmap → raster ESC/POS → Bluetooth Classic SPP por BluetoothPrinterManager.
- O protocolo de imagem usa largura de 384 pontos (58 mm); o envio Bluetooth é feito em blocos para reduzir perdas em impressoras com buffer limitado.
- Não há ponte Capacitor nem fluxo paralelo de impressão HTML/texto no APK atual.
- No navegador comum, a impressão continua usando o fluxo web.

## Títulos e renderizadores

O código Android mantém renderizadores próprios, incluindo SuperSenaReceiptBitmapGenerator e PixPremioTitleBitmapGenerator. A implementação da interface APE deve preservar essa separação e acrescentar ou ajustar renderizadores somente conforme o contrato oficial de cada produto.

## Identificação Android

- O nome do APK e a identificação visual devem acompanhar a marca APE.
- O identificador do pacote atual é br.com.meuvalepix.app; alterações de applicationId exigem planejamento de migração/instalação e não fazem parte da mudança de navegação.
- A versão Android é definida no Gradle.

## Bluetooth

O app lista somente impressoras Bluetooth já pareadas, conecta por Bluetooth Classic SPP e salva o MAC/nome para reconexão. A impressora precisa estar pareada nas configurações Bluetooth do Android antes de ser selecionada no aplicativo. Como não faz descoberta Bluetooth, solicita apenas BLUETOOTH_CONNECT no Android 12 ou superior; no Android 11 e anteriores usa a permissão legada BLUETOOTH. A permissão é solicitada quando o operador abre a configuração da impressora, não durante o login.

A seleção deve permanecer salva e ser reconectada silenciosamente nas próximas aberturas, sem exigir novo pareamento.

## Gerar APK localmente

Na raiz do repositório:

```bash
cd android-app
gradle assembleDebug
```

Saída: app/build/outputs/apk/debug/app-debug.apk.

## GitHub Actions

O workflow .github/workflows/build-unified-apk.yml é manual e pode ser iniciado pela aba **Actions**. Ele gera um APK debug para testes, não um pacote release assinado para distribuição. O artefato Meu-Vale-Pix-Android-Debug-APK fica disponível por 14 dias.

## Requisitos

- Min SDK 24
- Target SDK 34
- Java 17
- Gradle 8.7
- Android Gradle Plugin 8.6.1

## Segurança e limites

- A confirmação de pagamento Pix ocorre exclusivamente no backend, após validação do webhook.
- Exibição/leitura do QR Code não confirma pagamento.
- Dinheiro exige confirmação explícita registrada no servidor.
- O APK não contém segredos de provedores de pagamento.
- Não publicar, fazer deploy, alterar dados de produção, executar operações financeiras reais ou distribuir APK sem autorização expressa.
