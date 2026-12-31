# Arquitetura técnica — APE

**Documento técnico de referência do estado implementado.** A arquitetura descrita deve ser conferida contra o código e os testes antes de qualquer alteração. Regras históricas e arquivos em `docs/originais/` são preservados para rastreabilidade, mas não prevalecem sobre as regras vigentes deste documento e das especificações atuais dos produtos.

## 1. Visão geral

APE — Assessoria de Promoção e Eventos — é uma plataforma única que reúne os produtos **Pix Prêmio** e **Super Sena**, com operação web, API, banco de dados e aplicativo Android de maquininha no mesmo repositório. Os produtos diferem somente nas regras de emissão/numeração, modalidade de sorteio e apuração/distribuição dos prêmios. Toda a estrutura da plataforma é comum: autenticação, cadastros, pagamentos, resgate de prêmios por QR Code e chave Pix, transferências, carteira e comissão do cambista, fechamento, cobranças, segurança, administração, auditoria e integrações. Não criar serviços financeiros paralelos por produto.

A aplicação web usa Next.js App Router. As páginas, componentes, Route Handlers e casos de uso ficam no projeto TypeScript. O PostgreSQL é a fonte persistente de verdade; Prisma fornece acesso e migrações. O Android é um cliente separado, não uma segunda implementação das regras financeiras: operações críticas são validadas no servidor.

## 2. Tecnologias e execução

- TypeScript, Next.js App Router e React para aplicação web e APIs.
- PostgreSQL como banco transacional.
- Prisma como ORM, schema e histórico de migrações.
- Zod para validação de payloads.
- Vitest, ESLint e TypeScript para qualidade.
- Aplicativo Android nativo em `android-app/`, com impressão térmica Bluetooth.
- GitHub Actions para validação contínua e compilação Android.
- Docker/Node conforme os arquivos de build e execução do repositório.

As versões e comandos exatos são os declarados em `package.json`, lockfile, workflow e Dockerfile. Não presumir que um serviço externo ou variável de ambiente está configurado apenas porque existe integração no código.

## 3. Organização do código

```text
/
├── src/
│   ├── app/                 # páginas, layouts e Route Handlers HTTP
│   ├── components/          # componentes de interface por área
│   ├── domain/              # regras puras, cálculos e validações
│   ├── modules/             # casos de uso e serviços de aplicação
│   ├── lib/                 # autenticação, sessão e infraestrutura comum
│   ├── generated/prisma/    # artefatos gerados; não editar manualmente
│   └── test/                # utilitários e configuração de testes
├── prisma/
│   ├── schema.prisma        # modelo relacional
│   └── migrations/          # migrações SQL versionadas
├── android-app/             # cliente Android da maquininha
├── docs/                    # especificações, decisões e auditorias
│   └── originais/           # documentos originais preservados
├── public/                  # assets públicos
├── scripts/                 # scripts operacionais e administrativos
└── .github/workflows/       # CI e compilação
```

### Responsabilidade das camadas

- `src/app`: interface de rotas e fronteira HTTP. Deve autenticar, autorizar, validar e delegar a regra de negócio aos módulos.
- `src/components`: apresentação e interação. Não é fonte de verdade para preço, autorização, sorteio ou confirmação de pagamento.
- `src/domain`: cálculos e regras determinísticas sem dependência direta de rede ou banco.
- `src/modules`: orquestração de casos de uso, transações e integração entre domínio e persistência.
- `src/lib`: serviços compartilhados, sessão, autenticação e infraestrutura.
- `prisma`: estrutura persistente e evolução versionada do banco.
- `android-app`: experiência da maquininha, autenticação operacional e impressão; o servidor continua responsável por validar a operação e confirmar pagamentos.

## 4. Produtos e limites de domínio

### 4.1 Pix Prêmio

- Usa uma única fila global compartilhada entre lojas e cambistas.
- Há somente um grupo global ativo/em formação por vez.
- O grupo possui um snapshot próprio de tamanho, quantidade de ganhadores e versão da regra.
- A quantidade de ganhadores permanece em **1**. O tamanho do grupo é configurável pelo Administrador Geral.
- O preço do título é configurável pelo Administrador Geral.
- Rateio vigente: 50% fundo do ganhador, 30% plataforma e 20% cambista.
- O sorteio é disparado pelo fechamento do grupo, não pelo fechamento financeiro do cambista.
- O fechamento cria automaticamente o grupo seguinte; o grupo já aberto mantém seu snapshot.

### 4.2 Super Sena

- Produto numérico independente, sem grupo global do Pix Prêmio.
- Cada título/jogada recebe número de seis algarismos gerado no servidor e participa da rodada definida pelo fluxo do produto.
- O valor da jogada é configurável pelo Administrador Geral.
- As categorias, multiplicadores, horários de sorteio, comissão e acerto seguem `docs/SUPER_SENA.md` e as regras vigentes implementadas.
- Não aplicar ao Super Sena o rateio 50%/30%/20% do Pix Prêmio.

## 5. Configurações comerciais persistentes

A configuração global `product_pricing` é armazenada em `Setting` como JSON validado por `src/domain/product-pricing.ts`. Contém:

- `pixPremioTitleCents`: preço do título Pix Prêmio, em centavos inteiros.
- `superSenaPlayCents`: valor da jogada Super Sena, em centavos inteiros.

Valores iniciais: R$ 5,00 para cada produto. Faixa validada pelo servidor: R$ 1,00 a R$ 1.000.000,00. A interface administrativa não é a autoridade: a API valida e persiste. A rota `/api/admin/product-pricing` é exclusiva do ADMIN, valida a origem da requisição e registra `SettingChange` e `AuditEvent` (`PRODUCT_PRICING_UPDATED`).

Novas compras leem a configuração vigente no servidor. Compras existentes e replays idempotentes preservam o valor já gravado em `Purchase.totalCents`/pagamento; uma alteração de preço não recalcula cobranças ou compras anteriores.

A configuração global do grupo Pix Prêmio é administrada separadamente pela configuração de sorteio compartilhado. O tamanho permitido é validado no servidor (1 a 100.000); a quantidade de ganhadores é invariavelmente 1. A alteração é auditada. O grupo ativo mantém `batchSize`, `winnersPerBatch` e `ruleVersion` gravados no próprio grupo; a nova configuração se aplica ao próximo grupo criado.

## 6. Persistência e consistência

- Valores monetários são armazenados em centavos inteiros.
- `Setting` guarda configurações globais; `SettingChange` registra histórico de mudanças.
- `AuditEvent` registra ações administrativas e eventos relevantes.
- Compras, pagamentos, títulos/cupons, grupos, participações, comissões e movimentos financeiros são persistidos em modelos Prisma definidos em `prisma/schema.prisma`.
- Migrations são append-only por padrão: não apagar ou reescrever migrações já aplicadas.
- Snapshots em compras/títulos/grupos preservam as regras aplicadas no momento de contratação ou criação.
- Operações de emissão, fechamento, sorteio, confirmação e liquidação devem ser transacionais e idempotentes.
- Filas e contadores devem ser protegidos contra concorrência por locks/constraints no banco; contagem persistida de membros é a referência para invariantes do grupo.

## 7. Pagamentos e integrações

- **Mercado Pago**: cobrança/entrada Pix de compras dos títulos, incluindo Pix Prêmio e Super Sena, conforme os fluxos implementados.
- **Asaas**: transferência/saída Pix para resgate de prêmio quando aplicável ao fluxo de payout aprovado.
- A criação de QR Code não confirma pagamento.
- A confirmação exige validação server-side do estado e valor junto ao provedor, com webhook/reconciliação, idempotência e proteção contra duplicidade.
- Dinheiro em espécie é registrado pelo fluxo autorizado de caixa; não deve ser tratado como confirmação de Pix.
- Não implementar cartão, NFC ou maquininhas de cartão.

## 8. Autenticação, autorização e segurança

A sessão e a autorização são verificadas no servidor. O papel ADMIN é exigido para configurações globais. Operações de cambista são vinculadas ao login/usuário, não à maquininha física. Endpoints devem verificar sessão, papel, estado da conta, propriedade dos registros e origem quando aplicável. Segredos não podem ser versionados nem registrados em logs. A UI esconder ações não substitui autorização no backend.

## 9. Maquininha Android e impressão

A maquininha usa um único aplicativo Android nativo em Kotlin para os dois produtos e o menu do cambista. A tela principal vigente contém os três destinos SUPER SENA, PIX PRÊMIO e MENU DO CAMBISTA, com identificação visual APE. As telas dos produtos apresentam PIX, DINHEIRO e VOLTAR. O login do cambista é único. O APK usa renderizadores próprios para cada título e Bluetooth Classic SPP/ESC-POS. O pareamento é feito nas configurações Bluetooth do Android; o app seleciona e tenta reconectar a impressora salva. **Limite de implementação documentado:** o README Android informa que as escolhas PIX/DINHEIRO e as seções do menu ainda são estado de navegação visual no esqueleto CashierWorkspace; não declarar o fluxo operacional do APK completo antes da integração real e dos testes de ponta a ponta. A confirmação Pix continua exclusivamente no backend. QR Code impresso identifica/consulta o título, não confirma pagamento.

## 10. Qualidade, estado de implementação e limites operacionais

A existência de código, tela, endpoint ou modelo não comprova fluxo integralmente integrado. O estado deve ser classificado como especificado, implementado, testado e homologado separadamente. Em particular, a navegação e impressão Android estão descritas em `android-app/README.md`, mas os fluxos de PIX/DINHEIRO e menu financeiro ainda exigem integração operacional e testes de ponta a ponta. A integração financeira diária Pix Prêmio também deve ser conferida em `docs/INTEGRACAO_PRODUTOS_APE.md` antes de ser considerada concluída. Antes de integrar alterações: executar validações Prisma, TypeScript, testes, lint, build web e compilação Android conforme aplicável. CI é o gate de validação. Não fazer merge em `main`, deploy, migração em produção, alteração de dados reais, cobrança ou transferência Pix real sem autorização expressa. Documentos em `docs/originais/` são preservados e não devem ser reescritos para simular decisões atuais.

## 11. Documentos de referência

- `docs/PIX_PREMIO.md`: especificação funcional do Pix Prêmio.
- `docs/SUPER_SENA.md`: especificação funcional do Super Sena.
- `docs/PRODUCT_RULES.md`: regras gerais de produto vigentes, quando não conflitarem com as especificações específicas.
- `docs/DECISAO_PRECOS_E_GRUPO_CONFIGURAVEIS.md`: decisão sobre preços e tamanho de grupo configuráveis.
- `docs/SECURITY_ARCHITECTURE.md`: controles de segurança.
- `docs/originais/`: documentos de origem preservados para rastreabilidade.
