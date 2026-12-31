# APE — Assessoria de Promoção e Eventos

Plataforma única que reúne os produtos **Pix Prêmio** e **Super Sena**, com núcleo compartilhado de autenticação, compras, pagamentos, comissões, fechamento, carteira, resgate de prêmios, transferências, administração, segurança e auditoria.

## Estrutura

- **Pix Prêmio:** fila e grupo globais; tamanho do grupo e quantidade de ganhadores configuráveis pelo Administrador Geral. Cada grupo preserva o snapshot de sua configuração e distribui igualmente o fundo de premiação entre os ganhadores sorteados.
- **Super Sena:** sorteios numéricos por rodadas, com as categorias dezena, centena, milhar, quina e sena. Quando há acerto em mais de uma categoria, paga-se somente a de maior precisão.
- **Operação financeira comum:** comissão de 20% para o cambista nos dois produtos, fechamento diário às 18h (Brasília), repasse integral das vendas CASH, carteira consolidada e saque Pix.
- **Pagamentos:** Mercado Pago para entrada de pagamentos de títulos; Asaas para transferências de prêmios e saques de carteira.
- **Meios de pagamento:** Pix e dinheiro para vendas. Não há cartão ou NFC. Prêmios são pagos por transferência Pix, nunca em espécie.

## Desenvolvimento e validação

A implantação será feita em banco novo e vazio, sem importar dados de sistemas anteriores. O código deve ser validado por Prisma, TypeScript, testes, lint, migrações em PostgreSQL descartável e build.

Não fazer merge, deploy, migração em produção, operação financeira real ou geração/distribuição de APK sem autorização expressa. O workflow de APK é manual e permanece separado da CI de qualidade.

## Documento oficial de acompanhamento

A única fonte oficial de acompanhamento, decisões, regras aprovadas, auditorias, implementação e pendências é [docs/BRANCH-STATUS.md](docs/BRANCH-STATUS.md). Outros arquivos técnicos ou históricos não constituem fontes normativas paralelas. Os documentos de origem em docs/originais/ devem ser preservados.
