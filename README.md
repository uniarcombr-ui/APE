## Premissa fundamental do projeto — leitura obrigatória

**A APE está sendo desenvolvida do zero. A plataforma nunca operou, nunca entrou em produção e será conectada a um banco de dados novo e vazio. Não existe histórico operacional anterior da APE nem dados de produtos, títulos, vendas, sorteios, prêmios, pagamentos, comissões, carteiras ou liquidações a preservar ou importar.**

**É proibido criar ou manter lógica de compatibilidade, migração de legado, snapshots históricos, créditos históricos, exceções ou mecanismos de preservação para dados que não existem.** Não inventar cenários de operação anterior. Implementar diretamente as regras atuais aprovadas, com schema e migrações adequados à instalação inicial em banco vazio. Testes devem criar seus próprios dados descartáveis; não devem simular uma base histórica inexistente como requisito de compatibilidade.

Essa premissa não impede que a APE registre seus próprios dados operacionais e de auditoria depois que entrar em funcionamento. Esses registros futuros devem seguir as regras atuais e não justificam compatibilidade com um passado fictício.

---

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
