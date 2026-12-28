# APE — Plataforma integrada de produtos

A APE hospeda dois produtos independentes em uma única aplicação:

- **Pix Prêmio** — Títulos de Capitalização com grupo global, pagamento de entrada via Mercado Pago e transferência de prêmio via Asaas.
- **Super Sena** — Títulos de Capitalização numéricos, com número da sorte de seis algarismos, rodadas próprias e regras financeiras próprias.

A identidade institucional é **APE — Assessoria de Promoção e Eventos**. O nome comercial de cada produto deve ser exibido separadamente; “Meu Vale Pix” é uma referência histórica do repositório/base original, não o nome comercial vigente do produto.

## Documentação normativa

- `docs/INTEGRACAO_PRODUTOS_APE.md` — arquitetura compartilhada, identidade do cambista, carteira consolidada, fechamentos, bloqueios, pagamentos e integração.
- `docs/PIX_PREMIO.md` — regras funcionais e financeiras do Pix Prêmio.
- `docs/SUPER_SENA.md` — regras funcionais e financeiras do Super Sena.
- `docs/AUDITORIA_BASE_LIMPA_VS_ESPECIFICACAO.md` — auditoria das divergências entre a base original e as especificações.

As especificações dos produtos prevalecem sobre comportamentos legados incompatíveis. A arquitetura compartilhada define somente o que é comum; não mistura filas, grupos, rodadas, regras econômicas ou apurações dos produtos.

## Limites de escopo

Esta base contempla somente Pix Prêmio e Super Sena. Não importar nem implementar o módulo independente de eventos, seus operadores, filas, prêmios, grupos, banco, autenticação ou regras financeiras. A expressão “Assessoria de Promoção e Eventos” permanece exclusivamente como nome institucional da APE.

## Desenvolvimento e operação

- Preservar histórico financeiro, títulos, vendas, resultados e migrations.
- Não remover migrations aplicadas nem reescrever dados históricos sem plano de compatibilidade.
- Não executar deploy, migrações em produção, transferências Pix reais ou alteração de credenciais sem autorização expressa.
- Não gerar APK de distribuição antes de concluir e validar os dois produtos e a impressão Bluetooth.
- Antes de integrar alterações, validar Prisma, TypeScript, testes, lint, migrations PostgreSQL descartáveis e build.
