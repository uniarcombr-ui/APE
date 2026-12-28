# Arquitetura — APE

## Produtos e fronteiras de domínio

A aplicação APE integra exclusivamente dois produtos:

1. **Pix Prêmio** — fila e grupo globais próprios, Títulos de Capitalização, preço, distribuição econômica, pagamentos e resgate conforme `docs/PIX_PREMIO.md`.
2. **Super Sena** — títulos numéricos de seis algarismos, rodadas a cada 15 minutos, cinco categorias premiadas, multiplicadores e fluxo financeiro conforme `docs/SUPER_SENA.md`.

Os produtos compartilham a aplicação, identidade do cambista, autenticação, carteira digital consolidada, fluxo de saque e componentes operacionais comuns descritos em `docs/INTEGRACAO_PRODUTOS_APE.md`. Não compartilham fila, grupo, rodada, apuração, percentual econômico, cobrança ou estado de bloqueio.

## Identidade e operação

- Mantenedora: **APE — Assessoria de Promoção e Eventos**.
- Produtos comerciais: **Pix Prêmio** e **Super Sena**.
- O cambista possui uma única conta/login para operar os dois produtos em várias maquininhas.
- O Administrador Geral mantém controle global.
- O participante consulta o Título de Capitalização e utiliza os fluxos públicos autorizados pelo produto.
- O APK Android utiliza a aplicação web e a ponte de impressão Bluetooth existente.

## Financeiro compartilhado

- Uma carteira digital consolidada por cambista e um único fluxo de saque.
- Cada lançamento de comissão deve preservar produto, fechamento e cobrança de origem.
- Fechamentos, cobranças, apurações e bloqueios permanecem separados por produto.
- Fechamento individual por cambista/login às 18h, horário `America/Sao_Paulo`.
- A quitação integral confirmada libera somente os créditos e o produto vinculados à cobrança correspondente.
- Pagamento presencial exige confirmação administrativa auditável; não há baixa parcial.
- Pix Prêmio: Mercado Pago para entrada das compras e Asaas para transferência dos prêmios.
- Super Sena: preservar os provedores e fluxos definidos em sua especificação funcional.

## Estrutura técnica

- `src/app`: páginas e rotas HTTP.
- `src/components`: interfaces públicas, administrativas, de cambista e participante.
- `src/modules`: serviços de domínio e integrações financeiras.
- `android-app`: APK Kotlin nativo, WebView e impressão Bluetooth.
- `prisma/schema.prisma`: modelo PostgreSQL.
- `prisma/migrations`: histórico de evolução do banco.
- `scripts`: processos internos e agendadores.

## Exclusões explícitas

Não faz parte desta plataforma um módulo independente de eventos, com cadastro de eventos/prêmios, operadores vinculados a eventos, filas por prêmio, grupos independentes, banco ou autenticação separados. Não criar modelos, rotas, telas, migrations ou jobs para esse domínio.

O nome institucional “Assessoria de Promoção e Eventos” e os registros técnicos genéricos de auditoria não representam esse módulo e permanecem válidos.

## Regras de manutenção

- As especificações em `docs/` são a referência normativa para implementação.
- Código legado divergente deve ser adaptado após análise de consumidores, compatibilidade e preservação histórica.
- Não remover migrations ou registros históricos sem plano explícito.
- Não executar deploy, alterações de infraestrutura, migrations em produção, transferências reais ou geração de APK sem autorização expressa.
- A auditoria inicial está registrada em `docs/AUDITORIA_BASE_LIMPA_VS_ESPECIFICACAO.md`.
