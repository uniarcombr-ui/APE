# Auditoria de integração das branches de desenvolvimento APE

**Data:** 2026-12-28  
**Branch de integração em andamento:** `feature/meu-vale-pix-desenvolvimento`  
**Branch doadora de funcionalidades Super Sena:** `feature/super-sena-desenvolvimento`  
**Repositório:** `uniarcombr-ui/APE`

## 1. Estado Git confirmado

- `feature/meu-vale-pix-desenvolvimento`: HEAD `68eb091f03ed57f2718d3e6a7f96e349c66d1d42`.
- `feature/super-sena-desenvolvimento`: HEAD `57c704a4b585a36487c51d6aae5b353fa816d209`.
- Ancestral comum identificado na comparação: `338b1e1a9617099382a0888bbf0ba34855191b5a`.
- A comparação informa 39 commits exclusivos da branch Pix Prêmio e 95 commits exclusivos da branch Super Sena.
- Portanto, as branches divergiram; nenhuma contém integralmente o trabalho exclusivo da outra.
- A branch `main` permanece no ancestral comum consultado e não foi alterada por este trabalho.

## 2. Conteúdo identificado em cada linha

### Branch `feature/meu-vale-pix-desenvolvimento`

- Navegação inicial APE do APK com SUPER SENA, PIX PRÊMIO e MENU DO CAMBISTA.
- Aplicativo Android no namespace/pacote `br.com.meuvalepix.app`.
- Ponte Android de impressão e renderizadores `PixPremioTitleBitmapGenerator` e `SuperSenaReceiptBitmapGenerator`.
- Estrutura e documentação do produto Pix Prêmio, incluindo as decisões atuais de entrada via Mercado Pago e saída via Asaas.
- Fluxos antigos de cupons/benefícios ainda presentes; eles não devem ser confundidos com o novo fluxo de Título de Capitalização definido em `docs/PIX_PREMIO.md`.

### Branch `feature/super-sena-desenvolvimento`

- Fluxo de venda do Super Sena com endpoints de compra Pix e dinheiro.
- Rotas de consulta de rodadas e prêmios do cambista.
- Componentes de venda, resumo de vendas, carteira, histórico de fechamento e pagamento de prêmios.
- Rotas de carteira consolidada, fechamentos e repasses do cambista.
- Serviços de compra numérica, cálculo, sorteio e fechamento.
- Migrations de carteira de repasses do Super Sena e de fechamentos com escopo por produto.
- Rotas administrativas para cambistas, cobranças de repasse, rodadas, prêmios e saques.
- O código Android dessa branch usa outro namespace de pacote (`br.com.loteriasupersena.app`), portanto não deve substituir automaticamente o APK APE existente.

## 3. Arquivos compartilhados que exigem reconciliação manual

As duas branches alteraram, entre outros, arquivos centrais:

- `prisma/schema.prisma` e migrations históricas;
- `package.json`, `package-lock.json`, configuração Next.js e ESLint;
- `src/app/api/auth/*`, autenticação, sessão e autorização;
- `src/app/cashier/page.tsx`, login e alteração de senha;
- `src/app/globals.css`, layout, cabeçalho e identidade visual;
- `android-app/app/build.gradle.kts`, Manifest, layout e estilos Android;
- `android-app/README.md`, `docs/INTEGRACAO_PRODUTOS_APE.md`, `docs/PIX_PREMIO.md` e `docs/SUPER_SENA.md`.

Não fazer merge automático sem revisar esses conflitos. Em especial, não substituir o pacote Android APE por `br.com.loteriasupersena.app`, não descartar renderizadores já existentes e não sobrescrever migrations sem verificar a sequência e a compatibilidade do banco.

## 4. Estratégia de integração para a implementação

A branch `feature/meu-vale-pix-desenvolvimento` permanece como linha de trabalho da navegação APE e do APK unificado. A branch `feature/super-sena-desenvolvimento` deve ser tratada como fonte de funcionalidades do Super Sena e do financeiro comum já desenvolvido.

A integração será feita em fatias auditáveis, preservando os dois produtos:

1. Comparar e reconciliar o schema Prisma e a sequência de migrations, preservando histórico e identificadores.
2. Incorporar os serviços de domínio e APIs do Super Sena, incluindo compra Pix via Mercado Pago, confirmação por webhook, dinheiro, emissão de recibo/título e idempotência.
3. Incorporar os fechamentos e repasses por produto e a carteira consolidada única do cambista, mantendo créditos identificados pela origem e bloqueios independentes por produto.
4. Implementar as rotas reais do novo fluxo Pix Prêmio conforme `docs/PIX_PREMIO.md`; não reutilizar a API antiga de cupons como substituta.
5. Conectar os componentes de venda e financeiro à navegação APE.
6. Adaptar a ponte Android e os renderizadores existentes ao contrato de impressão de cada produto, mantendo o pacote APE.
7. Executar testes unitários, de rotas, PostgreSQL, typecheck, lint e compilação Android antes de considerar a integração pronta.

## 5. Regras de separação que não podem ser quebradas

- Uma única autenticação CASHIER e um único APK APE.
- Dois produtos independentes: Pix Prêmio e Super Sena.
- Cada produto mantém regras, compras, pagamentos, títulos/recibos, filas ou rodadas, apuração e obrigações próprios.
- Carteira e saque do cambista são únicos e consolidados; cada crédito mantém origem por produto.
- Fechamentos, cobranças, repasses e bloqueios são separados por produto.
- Pix Prêmio: compra do título via Mercado Pago; transferência do prêmio ao ganhador via Asaas.
- Super Sena: preservar o fluxo de entrada via Mercado Pago e as regras de saída de prêmio definidas em `docs/SUPER_SENA.md`.
- QR Code de cobrança não confirma pagamento. A confirmação Pix é feita no servidor por webhook validado e/ou reconciliação canônica.
- Dinheiro exige confirmação explícita do operador e registro no servidor.
- A `main` permanece intacta até integração, testes e revisão concluídos.

## 6. Estado desta auditoria

Implementado na branch de integração, em commits separados:

- Navegação APE inicial e comportamento de retorno à tela principal do APK.
- Extensão aditiva do schema Prisma para carteira consolidada, lançamentos de comissão bloqueados por produto, períodos de fechamento e cobrança de repasse.
- Cópia das migrations de fechamento/cobrança e isolamento por produto, mantendo as tabelas e modelos exclusivos de lojas/cupons/eventos já existentes nesta branch.
- Endpoint autenticado de carteira e solicitação de saque consolidado.
- Histórico de fechamentos com filtro explícito por produto.
- Módulos de cálculo do fechamento Super Sena, fechamento automático diário às 18h de Brasília e reconciliação de cobranças de repasse Mercado Pago.
- Fluxo de venda do Super Sena na maquininha: bilhete único de R$ 5,00, número de seis algarismos gerado pelo sistema, Pix Mercado Pago ou dinheiro, consulta de status e recibo oficial.
- Webhook autenticado do Mercado Pago e rotinas de confirmação/reconciliação do pagamento, alocação posterior de vendas em dinheiro e ciclo automático de rodadas de 15 minutos (96 por dia), em endpoint separado da manutenção do Pix Prêmio.
- Worker interno protegido por segredo próprio `CASHIER_SETTLEMENT_SECRET`.
- Interfaces de carteira, histórico de fechamentos e cobranças Pix conectadas ao Menu do Cambista.
- Painel do Administrador Geral para acompanhar repasses pendentes e confirmar recebimento presencial integral, sem baixa parcial.
- Painel administrativo do Super Sena para consultar rodadas, fechar apostas, sortear resultados, configurar os multiplicadores e acompanhar/registrar pagamentos de prêmios.
- Consulta pública do Título de Capitalização pelo QR Code, com solicitação de recebimento Pix e cálculo de taxas conforme as regras do Super Sena; a solicitação está disponível para títulos de venda online e por cambista.
- Tela inicial da maquininha exibe o estado de bloqueio do Super Sena e oferece acesso direto à cobrança pendente.
- Testes unitários para cálculo de fechamento, quitação de repasse, histórico por produto e autenticação do worker.

Ainda pendente:

- Executar com sucesso `prisma validate`, geração do client, typecheck, lint e suíte Vitest em ambiente de CI. O workflow foi habilitado para esta branch; a primeira execução parou na auditoria de identificadores legados, que foi corrigida antes de uma nova validação completa.
- Revisar e executar os testes de concorrência com PostgreSQL; os testes importados foram ajustados para usar o banco de teste APE `meuvalepix_test`.
- Integrar à administração a consulta e o fluxo completo de resgate/transferência de prêmios ao ganhador via Pix, respeitando as regras de taxa e a solicitação pelo QR Code do Título.
- Integrar e auditar a ponte de impressão web/APK; o APK APE já expõe `imprimirSuperSenaReciboJson`, e o recibo web já usa esse evento nativo, mas o ciclo completo de impressão ainda precisa de teste físico.
- Implementar a apuração própria do Pix Prêmio no financeiro do cambista, sem reutilizar a apuração Super Sena.
- Auditar a segurança e o ciclo operacional da chave Pix e da solicitação de prêmio Super Sena, incluindo confirmação administrativa da transferência e trilha de auditoria.
- Conectar a situação Liberado/Bloqueado dos produtos na tela principal da maquininha.
- Revisar jobs, webhooks e reconciliação em ambiente de homologação.

Não houve merge entre as branches, alteração de `main`, deploy, migração em produção ou ativação de pagamento real.
