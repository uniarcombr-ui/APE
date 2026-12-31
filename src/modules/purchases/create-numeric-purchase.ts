import { randomBytes, randomInt } from "node:crypto";
import { Prisma, PaymentMethod, RoundStatus, type PrismaClient } from "../../generated/prisma/client";
import { calculateCommissionCents } from "../../domain/cashier-commission";
import { allocateNumberStake } from "../../domain/allocate-number-stake";
import { DEFAULT_NUMERIC_PRIZE_MULTIPLIERS, createNumericPrizeRuleSnapshot, NUMERIC_PRIZE_RULE_VERSION, parseNumericPrizeMultipliers } from "../../domain/numeric-prize-rules";
import { selectNextValidRounds } from "../payments/select-next-valid-rounds";
import { DEFAULT_PRODUCT_PRICING, parseProductPricing } from "../../domain/product-pricing";
import { PurchaseServiceError } from "./purchase-service-error";

export type NumericPurchaseInput = {
  idempotencyKey: string;
  playerId?: string;
  cashierId?: string;
  customerId?: string;
  paymentMethod?: "PIX" | "CASH";
  paymentProvider?: "MERCADO_PAGO";
};

export async function createNumericPurchase(prisma: PrismaClient, input: NumericPurchaseInput, decisionTimeOverride?: Date) {
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 200) throw new PurchaseServiceError("A valid idempotency key is required", "INVALID_IDEMPOTENCY_KEY");
  const roundCount = 1;
  const pricingSetting = await prisma.setting.findUnique({ where: { key: "product_pricing" } });
  let pricing = DEFAULT_PRODUCT_PRICING;
  if (pricingSetting) { let raw: unknown; try { raw = JSON.parse(pricingSetting.value); } catch { throw new PurchaseServiceError("A configuração de preços está inválida.", "INVALID_PURCHASE"); } const parsed = parseProductPricing(raw); if (!parsed) throw new PurchaseServiceError("A configuração de preços está inválida.", "INVALID_PURCHASE"); pricing = parsed; }
  const stakeCents = pricing.superSenaPlayCents;
  const numbers = [String(randomInt(0, 1_000_000)).padStart(6, "0")];
  const paymentMethod = input.paymentMethod === "CASH" ? PaymentMethod.CASH : PaymentMethod.PIX;
  if (paymentMethod === PaymentMethod.CASH && (!input.cashierId || input.playerId)) throw new PurchaseServiceError("Cash sales must be created by an authenticated cashier", "INVALID_ACTOR");
  if (Boolean(input.playerId) === Boolean(input.cashierId)) throw new PurchaseServiceError("Exactly one player or cashier must own the purchase", "INVALID_ACTOR");

  const allocation = allocateNumberStake(stakeCents);
  const perRoundCents = stakeCents;
  const totalCents = perRoundCents * roundCount;
  if (!Number.isSafeInteger(perRoundCents) || perRoundCents > 2_147_483_647 || totalCents > 2_147_483_647) throw new PurchaseServiceError("Purchase total exceeds the database integer limit", "INVALID_PURCHASE");

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        // Coordinate cashier sales with the administrator's settlement boundary.
        if (input.cashierId) {
          await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${input.cashierId} AND "role" = 'CASHIER' FOR UPDATE`;
        }
        const existing = await tx.purchase.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { participations: { include: { numericLines: true } }, payment: true, numericIntent: true },
        });
        if (existing) {
          const sameOwner = existing.productCode === "SUPER_SENA" && existing.paymentMethod === paymentMethod && existing.playerId === (input.playerId ?? null) &&
            existing.cashierId === (input.cashierId ?? null) && existing.customerId === (input.customerId ?? null);
          const intent = existing.numericIntent;
          const savedAllocation = intent?.allocation && typeof intent.allocation === "object" && !Array.isArray(intent.allocation)
            ? intent.allocation as Record<string, unknown> : null;
          const sameIntent = intent
            ? intent.roundCount === roundCount && savedAllocation !== null && Object.keys(savedAllocation).length === 5 &&
              Number.isSafeInteger(existing.totalCents) && existing.totalCents > 0
            : existing.participations.length === roundCount &&
              existing.participations.every((part) => part.totalCents === existing.totalCents && part.numericLines.length === 1);
          if (!sameOwner || !sameIntent) throw new PurchaseServiceError("The idempotency key was already used for a different purchase", "IDEMPOTENCY_CONFLICT");
          return existing;
        }

        // Financial blocking belongs to the cashier login, not to a product
        // or terminal. Any unpaid consolidated remittance blocks new sales
        // across both APE products.
        if (input.cashierId) {
          const pendingRemittance = await tx.cashierRemittanceCharge.findFirst({
            where: { cashierId: input.cashierId, status: "PENDING" },
            select: { id: true },
          });
          if (pendingRemittance) {
            throw new PurchaseServiceError("A conta do cambista está bloqueada até a quitação integral do repasse.", "CASHIER_FINANCIAL_BLOCKED");
          }
        }

        const configuredRules = await tx.setting.findUnique({ where: { key: "numeric_prize_multipliers" } });
        let currentMultipliers = DEFAULT_NUMERIC_PRIZE_MULTIPLIERS;
        if (configuredRules) {
          let parsedValue: unknown;
          try { parsedValue = JSON.parse(configuredRules.value); }
          catch { throw new PurchaseServiceError("A configuração de multiplicadores está inválida. Contate o administrador.", "INVALID_PRIZE_CONFIGURATION"); }
          const validated = parseNumericPrizeMultipliers(parsedValue);
          if (!validated) throw new PurchaseServiceError("A configuração de multiplicadores está inválida. Contate o administrador.", "INVALID_PRIZE_CONFIGURATION");
          currentMultipliers = validated;
        }
        const snapshot = createNumericPrizeRuleSnapshot(currentMultipliers);
        const maximumLinePrizeCents = Math.max(
          allocation.tensCents * currentMultipliers.tens,
          allocation.hundredsCents * currentMultipliers.hundreds,
          allocation.milharCents * currentMultipliers.milhar,
          allocation.quinaCents * currentMultipliers.quina,
          allocation.senaCents * currentMultipliers.sena,
        );
        if (!Number.isSafeInteger(maximumLinePrizeCents) || maximumLinePrizeCents > 2_147_483_647) {
          throw new PurchaseServiceError("Os multiplicadores atuais tornam o prêmio máximo maior que o limite financeiro suportado.", "INVALID_PURCHASE");
        }

        const isCash = paymentMethod === PaymentMethod.CASH;
        const isConfirmed = isCash;
        let selectedRounds: Array<{ id: string }> = [];
        let decisionTime: Date | null = null;

        if (isConfirmed) {
          const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "Round"
            WHERE "status" IN ('OPEN', 'SCHEDULED')
              AND "startsAt" < "cutoffAt"
              AND "cutoffAt" < "resultAt"
              AND "cutoffAt" > clock_timestamp()
              AND "resultAt" > clock_timestamp()
            ORDER BY "resultAt" ASC, "id" ASC
            LIMIT ${roundCount}
            FOR UPDATE
          `;
          decisionTime = decisionTimeOverride ?? (await tx.$queryRaw<Array<{ decisionTime: Date }>>`
            SELECT clock_timestamp() AS "decisionTime"
          `)[0]!.decisionTime;
          const available = await tx.round.findMany({
            where: { id: { in: lockedRows.map((row) => row.id) }, status: { in: [RoundStatus.OPEN, RoundStatus.SCHEDULED] }, cutoffAt: { gt: decisionTime } },
            orderBy: [{ resultAt: "asc" }, { id: "asc" }],
          });
          selectedRounds = selectNextValidRounds(available, roundCount, decisionTime);
          // Cash received remains recorded if the scheduler is between rounds.
        }

        
        const allocationPending = isConfirmed && selectedRounds.length !== roundCount;
        const allocatedNow = isConfirmed && !allocationPending;
        const receiptCode = allocatedNow ? "SQ-" + randomBytes(8).toString("hex").toUpperCase() : null;
        const created = await tx.purchase.create({
          data: {
            playerId: input.playerId ?? null, cashierId: input.cashierId ?? null, customerId: input.customerId ?? null,
            status: allocatedNow ? "CONFIRMED" : "PENDING_PAYMENT", productCode: "SUPER_SENA", paymentMethod, totalCents, currency: "BRL",
            receiptCode, confirmedAt: allocatedNow ? decisionTime : null, idempotencyKey: input.idempotencyKey,
            ...(allocatedNow ? {
              participations: { create: selectedRounds.map((round) => ({
                roundId: round.id, status: "CONFIRMED", totalCents: perRoundCents, confirmedAt: decisionTime!,
                numericLines: { create: numbers.map((numberValue) => ({
                  numberValue, ...allocation, ruleVersion: NUMERIC_PRIZE_RULE_VERSION, ruleSnapshot: snapshot,
                })) },
              })) },
            } : {
              numericIntent: { create: {
                roundCount, numbers, allocation, ruleVersion: NUMERIC_PRIZE_RULE_VERSION, ruleSnapshot: snapshot,
              } },
              ...(!isConfirmed ? {
                payment: { create: { provider: input.paymentProvider ?? "MERCADO_PAGO", status: "PENDING", amountCents: totalCents, idempotencyKey: "pix-payment:" + input.idempotencyKey } },
              } : {}),
            }),
          },
          include: { participations: { include: { numericLines: true } }, payment: true, numericIntent: true },
        });

        if (isCash && input.cashierId) {
          const cashier = await tx.user.findFirst({ where: { id: input.cashierId, role: "CASHIER", status: "ACTIVE" }, select: { id: true } });
          if (!cashier) throw new PurchaseServiceError("Cashier is not active", "INVALID_ACTOR");
          await tx.cashierCommission.create({ data: {
            purchaseId: created.id, cashierId: input.cashierId, rateBasisPoints: 2000,
            amountCents: calculateCommissionCents(totalCents, 2000),
          } });
          await tx.auditEvent.create({ data: {
            actorId: input.cashierId, action: "NUMERIC_CASH_PURCHASE_CONFIRMED", entityType: "Purchase", entityId: created.id,
            metadata: { receiptCode, totalCents, allocationPending },
          } });
        }
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const known = error instanceof Prisma.PrismaClientKnownRequestError;
      const serialization = known && (error.code === "P2034" ||
        (error.code === "P2010" && (error.meta?.code === "40001" || error.message.toLowerCase().includes("could not serialize access"))));
      const target = known ? error.meta?.target : undefined;
      const idempotencyRace = known && error.code === "P2002" && attempt === 0 &&
        ((Array.isArray(target) && target.includes("idempotencyKey")) || (typeof target === "string" && target.toLowerCase().includes("idempotencykey")));
      if ((serialization && attempt < 3) || idempotencyRace) {
        await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
}