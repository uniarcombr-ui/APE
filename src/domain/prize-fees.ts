import { PRIZE_FEE_THRESHOLD_CENTS } from "@/domain/payout-threshold";
export { PRIZE_FEE_THRESHOLD_CENTS } from "@/domain/payout-threshold";
export const ADMINISTRATIVE_FEE_RATE = 0.05;
export const BANK_TRANSACTION_FEE_RATE = 0.05;

export function calculatePrizeFees(grossCents: number) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0) {
    throw new Error("Invalid gross prize amount");
  }
  const appliesFees = grossCents >= PRIZE_FEE_THRESHOLD_CENTS;
  const administrativeFeeCents = appliesFees ? Math.round(grossCents * ADMINISTRATIVE_FEE_RATE) : 0;
  const transactionFeeCents = appliesFees ? Math.round(grossCents * BANK_TRANSACTION_FEE_RATE) : 0;
  return {
    grossCents,
    administrativeFeeCents,
    transactionFeeCents,
    totalFeeCents: administrativeFeeCents + transactionFeeCents,
    netCents: grossCents - administrativeFeeCents - transactionFeeCents,
  };
}

export type PrizeFeeBatchLine = {
  id: string;
  grossCents: number;
};

export function calculatePrizeFeeBatch<T extends PrizeFeeBatchLine>(lines: readonly T[]) {
  if (lines.length === 0) throw new Error("Prize fee batch cannot be empty");
  const seen = new Set<string>();
  for (const line of lines) {
    if (!line.id || seen.has(line.id)) throw new Error("Prize fee batch contains an invalid or duplicate line");
    if (!Number.isSafeInteger(line.grossCents) || line.grossCents <= 0) {
      throw new Error("Invalid gross prize amount in batch");
    }
    seen.add(line.id);
  }

  // Each winning title represents exactly one prize. Apply the threshold
  // independently to each winner's prize, never to the receipt/batch sum.
  const allocations = lines.map(line => {
    const fees = calculatePrizeFees(line.grossCents);
    return {
      id: line.id,
      grossCents: fees.grossCents,
      administrativeFeeCents: fees.administrativeFeeCents,
      transactionFeeCents: fees.transactionFeeCents,
      netCents: fees.netCents,
    };
  });
  const totals = allocations.reduce((sum, line) => ({
    grossCents: sum.grossCents + line.grossCents,
    administrativeFeeCents: sum.administrativeFeeCents + line.administrativeFeeCents,
    transactionFeeCents: sum.transactionFeeCents + line.transactionFeeCents,
    netCents: sum.netCents + line.netCents,
  }), { grossCents: 0, administrativeFeeCents: 0, transactionFeeCents: 0, netCents: 0 });
  if (!Object.values(totals).every(Number.isSafeInteger)) {
    throw new Error("Prize fee batch total is outside the safe integer range");
  }

  return {
    ...totals,
    totalFeeCents: totals.administrativeFeeCents + totals.transactionFeeCents,
    allocations,
  };
}
