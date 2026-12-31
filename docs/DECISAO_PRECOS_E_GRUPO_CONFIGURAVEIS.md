# Decisão arquitetural — preços dos produtos e tamanho do grupo Pix Prêmio

**Status:** decisão vigente e implementada na branch de desenvolvimento.  
**Escopo:** Admin Geral, persistência, APIs, criação de compras, fila e snapshots.  
**Data de registro:** 30/12/2026.

## 1. Decisão

Os valores comerciais não ficam mais fixados no código como regra imutável. O Administrador Geral pode alterar, pela interface administrativa, os seguintes parâmetros globais:

1. **Valor do título Pix Prêmio**.
2. **Valor da jogada Super Sena**.
3. **Tamanho do grupo global Pix Prêmio**.

Os valores iniciais continuam sendo R$ 5,00 para o título Pix Prêmio e R$ 5,00 para a jogada Super Sena. O tamanho inicial/histórico do grupo é 200 títulos. A quantidade inicial de ganhadores é **1**, mas o Administrador Geral pode configurá-la para grupos futuros, sempre sem superar a quantidade de títulos do grupo.

## 2. Preços globais

A configuração é persistida em `Setting`, chave `product_pricing`, com a estrutura:

```json
{
  "pixPremioTitleCents": 500,
  "superSenaPlayCents": 500
}
```

Os valores são inteiros em centavos. Cada preço aceita de **500 a 100.000.000 centavos (R$ 5,00 a R$ 1.000.000,00)**. O mínimo de R$ 5,00 aplica-se igualmente ao título Pix Prêmio (Meu Vale Pix) e à jogada Super Sena. Na ausência de configuração persistida, o backend utiliza os defaults de R$ 5,00.

### Fluxo administrativo

- A tela do Administrador Geral apresenta os dois campos de preço.
- `GET /api/admin/product-pricing` lê a configuração.
- `PUT /api/admin/product-pricing` valida a sessão ADMIN, a origem, o formato e os limites; persiste a configuração.
- A alteração é transacional e cria registro em `SettingChange` e `AuditEvent`, ação `PRODUCT_PRICING_UPDATED`.
- O backend, e não o navegador, determina o valor da compra.

### Aplicação em novas compras

- Novas compras Pix Prêmio usam `pixPremioTitleCents`.
- Novas compras Super Sena usam `superSenaPlayCents`.
- A cobrança Pix e o registro da compra usam o mesmo valor calculado no servidor.
- O replay de uma chave de idempotência retorna a compra original; não recalcula seu valor usando a configuração atual.

### Imutabilidade histórica

Uma alteração de preço afeta somente novas compras. Compras já criadas, cobranças existentes, pagamentos confirmados, títulos emitidos e respectivos registros financeiros mantêm o valor originalmente gravado. Não reprecificar compras, não atualizar cobranças antigas e não alterar snapshots históricos.

## 3. Tamanho do grupo Pix Prêmio

- O Administrador Geral pode configurar o tamanho do grupo global.
- Validação de servidor: inteiro de 1 a 100.000.
- A quantidade de ganhadores (`winnersPerBatch`) é configurável globalmente entre 1 e `batchSize`; cada grupo grava sua quantidade no snapshot.
- A fila continua global e compartilhada entre lojas e cambistas.
- Não criar uma fila por loja ou por cambista.

### Snapshot e vigência

Cada grupo guarda seu próprio `batchSize`, `winnersPerBatch` e `ruleVersion`. Alterar a configuração não redimensiona, não fecha e não reescreve o grupo ativo. O grupo em andamento termina conforme seu snapshot original. O novo tamanho é aplicado ao próximo grupo criado depois do fechamento/sorteio do atual.

O fechamento e sorteio continuam automáticos ao atingir a capacidade registrada no grupo ativo. O sistema cria automaticamente o grupo seguinte, usando a configuração global mais recente.

## 4. Arquivos e componentes relacionados

| Responsabilidade | Implementação |
|---|---|
| Modelo/validação de preço e defaults | `src/domain/product-pricing.ts` |
| API administrativa de preços | `src/app/api/admin/product-pricing/route.ts` |
| Interface de preços no Admin Geral | `src/components/admin/admin-product-pricing.tsx` |
| Aplicação do preço Super Sena | `src/modules/purchases/create-numeric-purchase.ts` |
| Aplicação do preço Pix Prêmio | `src/app/api/cashier/coupons/pix/route.ts` |
| Confirmação e consistência de valor | `src/modules/payments/confirm-payment.ts` |
| Configuração/serviço de grupo Pix Prêmio | `src/modules/benefits/issue-coupon.ts` |
| API de configuração de grupo | `src/app/api/admin/coupon-draw-config/route.ts` |
| Interface de grupo no Admin Geral | `src/components/admin/admin-shared-coupon-draw-config.tsx` |
| Composição do painel | `src/app/admin/page.tsx` |

## 5. Invariantes obrigatórios

1. Nenhum valor enviado pelo cliente pode substituir o preço calculado no servidor.
2. O preço mínimo de cada produto é R$ 5,00; a API, o domínio e a interface administrativa devem rejeitar qualquer valor inferior.
3. A cobrança do provedor deve corresponder ao total persistido na compra.
4. Idempotência sempre preserva o valor da operação original.
5. Valores são armazenados em centavos inteiros.
6. Toda alteração administrativa é auditada e mantém histórico anterior/novo.
7. O grupo ativo não muda de tamanho por alteração administrativa.
8. A quantidade de ganhadores Pix Prêmio é configurável por grupo, sempre entre 1 e a quantidade de títulos daquele grupo.
9. Não alterar registros históricos nem executar migrações/ações em produção sem autorização.
10. Rateio Pix Prêmio permanece 50% ganhador, 30% plataforma e 20% cambista; esta decisão não altera percentuais.
11. Esta decisão não autoriza merge em `main` nem deploy.

## 6. Regras fixas de premiação da Super Sena

- Os multiplicadores não são parâmetros comerciais editáveis pelo Administrador Geral.
- Os valores oficiais são fixos: Dezena **10×**, Centena **100×**, Milhar **1.000×**, Quina **10.000×** e Sena **100.000×**, conforme `docs/SUPER_SENA.md`.
- O Administrador Geral pode consultar os multiplicadores, mas a tela não oferece campos de edição e a API administrativa rejeita tentativas de alteração.
- Novas compras gravam snapshot dos multiplicadores oficiais. Compras e títulos antigos continuam usando exclusivamente o snapshot originalmente registrado, sem recálculo retroativo.
- A configuração antiga persistida em `Setting.numeric_prize_multipliers` não deve controlar novas compras. Não é apagada automaticamente para preservar histórico; o serviço de compra utiliza a constante aprovada no código.
- Portanto, os parâmetros configuráveis neste escopo são: preço Pix Prêmio, preço Super Sena, tamanho do grupo global Pix Prêmio e quantidade de ganhadores por grupo.

## 7. Sem configuração comercial por loja

- O cadastro/edição de loja no Administrador Geral não permite configurar comissão, modalidade de sorteio, tamanho de lote, quantidade de ganhadores ou limite de cupons por loja.
- As lojas participam da fila global Pix Prêmio; o tamanho do grupo e a quantidade de ganhadores são configurados exclusivamente na tela global descrita na seção 3.
- A comissão do cambista é fixa em 20% nos dois produtos e não é editável por loja.
- O fundo de premiação do Pix Prêmio é sempre 50% da arrecadação do grupo. Esse montante é dividido igualmente entre a quantidade de ganhadores definida para aquele grupo. O grupo guarda a quantidade de ganhadores no snapshot, e cada título vencedor guarda o valor exato individual em centavos.
- A edição de cadastro da loja permanece voltada aos dados administrativos, chave Pix operacional e status da loja. Os campos legados de configuração por loja que ainda existem no schema não devem ser usados para criar filas ou regras comerciais distintas.
