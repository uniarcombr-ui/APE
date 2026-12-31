# Arquitetura técnica — APE

**Visão técnica complementar da implementação.** Este arquivo não é documento oficial de regras nem fonte de verdade paralela. A única fonte oficial de acompanhamento e de decisões aprovadas da plataforma é `docs/BRANCH-STATUS.md`. Em caso de divergência, prevalece `docs/BRANCH-STATUS.md`; este arquivo deve ser atualizado para refletir o estado técnico confirmado no código e nos testes. Os documentos em `docs/originais/` são preservados para rastreabilidade.

## 1. Visão geral

APE — Assessoria de Promoção e Eventos — é uma plataforma única que reúne **Pix Prêmio** e **Super Sena**. Existe um único núcleo de aplicação, API, banco de dados, autenticação, cadastros, pagamentos, premiação, transferências, carteira, comissões, fechamento, cobranças, segurança, administração, auditoria e integrações. Os produtos são configurações/regras de negócio distintas executadas pelo mesmo núcleo; não são duas aplicações nem dois sistemas financeiros.

As únicas diferenças permitidas entre os produtos são as regras próprias de emissão/identificação, sorteio e cálculo/apuração dos prêmios:
- **Pix Prêmio:** títulos entram em uma fila e grupo global; cada grupo fechado realiza um sorteio e contempla a quantidade de ganhadores definida no snapshot daquele grupo, configurável pelo Administrador Geral (mínimo 1 e máximo igual ao tamanho do grupo).
- **Super Sena:** títulos numéricos participam de rodadas; um sorteio pode contemplar vários ganhadores, nas categorias dezena, centena, milhar, quina e sena.

Todo o restante é comum e implementado uma única vez. A comissão do cambista é de 20% nos dois produtos. Pagamentos de títulos usam o fluxo comum de entrada; resgate de qualquer prêmio ocorre pela leitura do QR Code do título e informação da chave Pix; saques e transferências usam o fluxo comum de saída. Não criar APIs, serviços, workers, carteiras, regras de comissão, telas administrativas ou integrações duplicadas por produto. Quando uma diferença de comportamento não estiver expressamente descrita como regra própria de sorteio/premiação, deve ser tratada como comum.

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

## 4. Diferenças funcionais permitidas entre os produtos

### 4.1 Pix Prêmio

- Uma fila global e um grupo global em formação por vez.
- Cada título recebe número da sorte dentro do grupo, sem repetição no mesmo grupo.
- Ao completar o tamanho configurado, o grupo é sorteado uma única vez e contempla a quantidade de ganhadores gravada no snapshot do grupo.
- O fundo de premiação corresponde a 50% da arrecadação do grupo e é dividido igualmente entre os ganhadores registrados no snapshot; a regra oficial e seu estado de implementação constam em `docs/BRANCH-STATUS.md`.

### 4.2 Super Sena

- Sorteio numérico por rodadas, sem usar o grupo global do Pix Prêmio.
- Cada título recebe um número da sorte de seis algarismos.
- Um resultado pode contemplar vários títulos/ganhadores, conforme as cinco categorias: dezena, centena, milhar, quina e sena.
- Os critérios, multiplicadores e cálculo dos prêmios são específicos do Super Sena e devem seguir as regras consolidadas em `docs/BRANCH-STATUS.md`.

Essas diferenças não autorizam duplicar a infraestrutura comum. O agendador/execução de sorteio pode ter mecanismos próprios quando a modalidade exigir, mas pagamento, confirmação, resgate, transferência, carteira, comissão, fechamento, cobrança, autenticação, administração e auditoria permanecem serviços comuns.

## 5. Configurações comerciais persistentes

A configuração global `product_pricing` é armazenada em `Setting` como JSON validado por `src/domain/product-pricing.ts`. Contém:

- `pixPremioTitleCents`: preço do título Pix Prêmio, em centavos inteiros.
- `superSenaPlayCents`: valor da jogada Super Sena, em centavos inteiros.

Valores iniciais: R$ 5,00 para cada produto. O piso comercial validado pelo servidor é R$ 5,00; o limite superior técnico atualmente definido é R$ 1.000.000,00. A interface administrativa não é a autoridade: a API valida e persiste. A rota `/api/admin/product-pricing` é exclusiva do ADMIN, valida a origem da requisição e registra `SettingChange` e `AuditEvent` (`PRODUCT_PRICING_UPDATED`).

Novas compras leem a configuração vigente no servidor. Compras existentes e replays idempotentes preservam o valor já gravado em `Purchase.totalCents`/pagamento; uma alteração de preço não recalcula cobranças ou compras anteriores.

A configuração global do grupo Pix Prêmio é administrada separadamente pela configuração de sorteio compartilhado. O tamanho permitido é validado no servidor (1 a 100.000); a quantidade de ganhadores também é configurável, entre 1 e o tamanho do grupo. O grupo ativo mantém `batchSize`, `winnersPerBatch` e `ruleVersion` gravados no próprio grupo; a nova configuração se aplica ao próximo grupo criado.

## 6. Persistência e consistência

- Valores monetários são armazenados em centavos inteiros.
- `Setting` guarda configurações globais; `SettingChange` registra histórico de mudanças.
- `AuditEvent` registra ações administrativas e eventos relevantes.
- Compras, pagamentos, títulos/cupons, grupos, participações, comissões e movimentos financeiros são persistidos em modelos Prisma definidos em `prisma/schema.prisma`.
- Migrations são append-only por padrão: não apagar ou reescrever migrações já aplicadas.
- Snapshots em compras/títulos/grupos preservam as regras aplicadas no momento de contratação ou criação.
- Operações de emissão, fechamento, sorteio, confirmação e liquidação devem ser transacionais e idempotentes.
- Filas e contadores devem ser protegidos contra concorrência por locks/constraints no banco; contagem persistida de membros é a referência para invariantes do grupo.

## 7. Pagamentos, premiação e provedores

A estrutura de pagamentos e saídas é única para os dois produtos. A configuração atual de provedores é **temporária**:
- **Entrada:** Mercado Pago para pagamento/compra de títulos dos dois produtos.
- **Saída:** Asaas para toda transferência ou saque da APE, incluindo pagamento de qualquer prêmio e saque da carteira consolidada do cambista.

A APE poderá substituir os dois provedores por um único fornecedor no futuro, após decisão expressa. Portanto, o domínio financeiro não pode depender diretamente de SDKs, nomes de provedores, payloads de webhook ou identificadores externos específicos. Implementar adaptadores/contratos substituíveis para cobrança e transferência, mantendo os casos de uso e estados financeiros comuns.

Regras obrigatórias compartilhadas:
- QR Code de cobrança ou do título, isoladamente, nunca confirma pagamento.
- A compra só é confirmada após validação server-side do estado, valor, moeda e referência da cobrança, com webhook/consulta canônica, reconciliação, idempotência e proteção contra duplicidade.
- O ganhador de qualquer produto solicita o resgate na própria plataforma: lê o QR Code do Título de Capitalização, informa a chave Pix e o servidor valida elegibilidade, valor, prazo e dados antes de solicitar a transferência. O prêmio só é marcado como pago após confirmação canônica do provedor de saída.
- A carteira do cambista é única e consolidada. A comissão é de 20% nos dois produtos; cada crédito conserva o produto de origem apenas para rastreabilidade, sem criar carteiras ou saques separados.
- Fechamento, cobrança e bloqueio financeiro seguem um fluxo comum, individual por cambista, às 18h de Brasília. O status de quitação e a liberação de créditos são aplicados de forma transacional e idempotente.
- Dinheiro em espécie é modalidade de recebimento de venda pelo cambista; nunca é forma de pagamento de prêmio.
- Não implementar cartão, NFC ou maquininhas de cartão.

## 8. Autenticação, autorização e segurança

A sessão e a autorização são verificadas no servidor. O papel ADMIN é exigido para configurações globais. Operações de cambista são vinculadas ao login/usuário, não à maquininha física. Endpoints devem verificar sessão, papel, estado da conta, propriedade dos registros e origem quando aplicável. Segredos não podem ser versionados nem registrados em logs. A UI esconder ações não substitui autorização no backend.

## 9. Maquininha Android e impressão

A maquininha usa um único aplicativo Android nativo em Kotlin para os dois produtos e o menu do cambista. A tela principal vigente contém os três destinos SUPER SENA, PIX PRÊMIO e MENU DO CAMBISTA, com identificação visual APE. As telas dos produtos apresentam PIX, DINHEIRO e VOLTAR. O login do cambista é único. O APK usa renderizadores próprios para cada título e Bluetooth Classic SPP/ESC-POS. O pareamento é feito nas configurações Bluetooth do Android; o app seleciona e tenta reconectar a impressora salva. **Limite de implementação documentado:** o README Android informa que as escolhas PIX/DINHEIRO e as seções do menu ainda são estado de navegação visual no esqueleto CashierWorkspace; não declarar o fluxo operacional do APK completo antes da integração real e dos testes de ponta a ponta. A confirmação Pix continua exclusivamente no backend. QR Code impresso identifica/consulta o título, não confirma pagamento.

## 10. Qualidade, estado de implementação e limites operacionais

A existência de código, tela, endpoint ou modelo não comprova fluxo integralmente integrado. O estado deve ser classificado como especificado, implementado, testado e homologado separadamente. Em particular, a navegação e impressão Android estão descritas em `android-app/README.md`, mas os fluxos de PIX/DINHEIRO e menu financeiro ainda exigem integração operacional e testes de ponta a ponta. A integração financeira diária Pix Prêmio deve ser conferida contra o código, os testes e o estado registrado em `docs/BRANCH-STATUS.md` antes de ser considerada concluída. Antes de integrar alterações: executar validações Prisma, TypeScript, testes, lint, build web e compilação Android conforme aplicável. CI é o gate de validação. Não fazer merge em `main`, deploy, migração em produção, alteração de dados reais, cobrança ou transferência Pix real sem autorização expressa. Documentos em `docs/originais/` são preservados e não devem ser reescritos para simular decisões atuais.

## 11. Referência oficial

- `docs/BRANCH-STATUS.md`: único documento oficial de acompanhamento e fonte de verdade das regras aprovadas, decisões, auditorias, implementação e pendências da APE.
- `docs/originais/`: documentos de origem preservados para rastreabilidade; não prevalecem sobre as decisões atuais.

Este arquivo descreve aspectos técnicos complementares e não cria regras funcionais ou financeiras próprias.
