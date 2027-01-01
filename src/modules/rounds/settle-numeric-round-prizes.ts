import { Prisma, RoundStatus, type PrismaClient } from "../../generated/prisma/client";
import { calculateNumberPrizeCents } from "../numbers/calculate-number-prize";
import { calculatePrizeFees } from "../../domain/prize-fees";
import { RoundSettlementError } from "./round-settlement-error";

function isSerializationConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return error.code === "P2034" ||
    (error.code === "P2010" && (error.meta?.code === "40001" || error.message.toLowerCase().includes("could not serialize access")));
}

/** Calculate and persist numeric prize obligations. Actual prize payment is a separate Asaas Pix transfer. */
export async function settleNumericRoundPrizes(prisma: PrismaClient, roundId: string, actorId?: string) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRawUnsafe<Array<{ id: string }>>(
          'SELECT "id" FROM "Round" WHERE "id" = $1 FOR UPDATE', roundId,
        );
        if (locked.length === 0) throw new RoundSettlementError("Round not found", "ROUND_NOT_FOUND");

        const round = await tx.round.findUnique({ where: { id: roundId } });
        if (!round) throw new RoundSettlementError("Round not found", "ROUND_NOT_FOUND");
        if (round.status !== RoundStatus.COMPLETED || !round.resultNumber) {
          throw new RoundSettlementError("A completed numeric result is required", "ROUND_NOT_DRAWN");
        }

        await tx.$queryRawUnsafe(
          'SELECT nl."id" FROM "NumericParticipationLine" nl JOIN "PurchaseParticipation" pp ON pp."id" = nl."participationId" JOIN "Purchase" p ON p."id" = pp."purchaseId" WHERE pp."roundId" = $1 AND pp."status" = \'CONFIRMED\' AND p."status" = \'CONFIRMED\' ORDER BY nl."id" FOR UPDATE OF nl',
          roundId,
        );

        const lines = await tx.numericParticipationLine.findMany({
          where: { participation: { is: { roundId, status: "CONFIRMED", purchase: { is: { status: "CONFIRMED" } } } } },
          include: { participation: { include: { purchase: true } } },
          orderBy: { id: "asc" },
        });

        let pendingPayouts = 0;
        let totalPrizeCents = 0;
        for (const line of lines) {
          let prize: number;
          try {
            prize = calculateNumberPrizeCents({
              numberValue: line.numberValue,
              tensCents: line.tensCents,
              hundredsCents: line.hundredsCents,
              milharCents: line.milharCents,
              quinaCents: line.quinaCents,
              senaCents: line.senaCents,
              ruleVersion: line.ruleVersion,
              ruleSnapshot: line.ruleSnapshot,
            }, round.resultNumber);
          } catch {
            throw new RoundSettlementError("Numeric bet or saved rule snapshot is invalid", "INVALID_RULE_SNAPSHOT");
          }

          if (line.prizeCents !== null && line.prizeCents !== prize) {
            throw new RoundSettlementError("Stored numeric prize differs from deterministic recalculation for line " + line.id, "INCONSISTENT_SETTLEMENT");
          }
          const feeSnapshot = line.prizeFeeRuleVersion && line.prizeFeeRuleVersion !== "LEGACY_NO_FEE_V1"
            ? {
                administrativeFeeCents: line.prizeAdministrativeFeeCents,
                transactionFeeCents: line.prizeTransactionFeeCents,
                netCents: line.prizeNetCents,
                feeRuleVersion: line.prizeFeeRuleVersion,
              }
            : (() => {
                const fees = calculatePrizeFees(prize);
                return {
                  administrativeFeeCents: fees.administrativeFeeCents,
                  transactionFeeCents: fees.transactionFeeCents,
                  netCents: fees.netCents,
                  feeRuleVersion: "PRIZE_REDEMPTION_FEES_10_PERCENT_V1",
                };
              })();
          if (line.prizeCents === null || !line.prizeFeeRuleVersion || line.prizeFeeRuleVersion === "LEGACY_NO_FEE_V1") {
            await tx.numericParticipationLine.update({
              where: { id: line.id },
              data: {
                prizeCents: prize,
                prizeAdministrativeFeeCents: feeSnapshot.administrativeFeeCents,
                prizeTransactionFeeCents: feeSnapshot.transactionFeeCents,
                prizeNetCents: feeSnapshot.netCents,
                prizeFeeRuleVersion: feeSnapshot.feeRuleVersion,
              },
            });
          }
          totalPrizeCents += prize;
          if (!Number.isSafeInteger(totalPrizeCents)) {
            throw new RoundSettlementError("Round prize total exceeds safe integer range", "INCONSISTENT_SETTLEMENT");
          }
          if (prize === 0) continue;

          // Digital Player participation is credited automatically to that Player's
          // internal wallet. Cashier-issued physical titles have no playerId and
          // remain outside this wallet flow; their bearer redemption is separate.
          if (line.participation.purchase.playerId) {
            const playerId = line.participation.purchase.playerId;
            await tx.ledgerEntry.createMany({
              data: [{
                userId: playerId,
                participationId: line.participationId,
                purchaseId: line.participation.purchase.id,
                productCode: line.participation.purchase.productCode,
                type: "PRIZE_CREDIT",
                amountCents: feeSnapshot.netCents,
                currency: "BRL",
                idempotencyKey: "numeric-player-prize-credit:" + line.id,
                description: "Crédito líquido de prêmio Super Sena após taxas administrativas e bancárias",
              }],
              skipDuplicates: true,
            });
            await tx.numericParticipationLine.updateMany({
              where: { id: line.id, prizeCreditedAt: null },
              data: { prizeCreditedAt: new Date() },
            });
            await tx.userNotification.createMany({
              data: [{
                userId: playerId,
                category: "PRIZE_CREDIT",
                title: "Prêmio Super Sena creditado",
                message: "Seu prêmio líquido foi creditado automaticamente na carteira digital, após os descontos de 5% da taxa administrativa e 5% da taxa de transações bancárias.",
                idempotencyKey: "super-sena-prize-notification:" + line.id,
                metadata: {
                  participationLineId: line.id, purchaseId: line.participation.purchase.id,
                  grossAmountCents: prize,
                  administrativeFeeCents: feeSnapshot.administrativeFeeCents,
                  transactionFeeCents: feeSnapshot.transactionFeeCents,
                  netAmountCents: feeSnapshot.netCents,
                  feeRuleVersion: feeSnapshot.feeRuleVersion,
                },
              }],
              skipDuplicates: true,
            });
          } else {
            // Cashier-issued physical title: obligation remains redeemable through
            // the existing bearer-title payout process, never the Player wallet.
            pendingPayouts += 1;
          }
        }

        const settlementAction = actorId
          ? "NUMERIC_ROUND_PRIZES_SETTLED"
          : "NUMERIC_ROUND_PRIZES_SETTLED_AUTOMATICALLY";
        const priorSettlementAudit = await tx.auditEvent.findFirst({
          where: { action: settlementAction, entityType: "Round", entityId: roundId },
          select: { id: true },
        });
        if (!priorSettlementAudit) {
          await tx.auditEvent.create({
            data: {
              ...(actorId ? { actorId } : {}),
              action: settlementAction,
              entityType: "Round",
              entityId: roundId,
              metadata: { eligibleLines: lines.length, pendingPayouts, totalPrizeCents },
            },
          });
        }

        return {
          roundId,
          status: "settled" as const,
          eligibleLines: lines.length,
          pendingPayouts,
          totalPrizeCents,
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isSerializationConflict(error) && attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
}
