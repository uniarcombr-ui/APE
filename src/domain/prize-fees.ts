export const ADMINISTRATIVE_FEE_RATE = 0.05;
export const BANK_TRANSACTION_FEE_RATE = 0.05;

export function calculatePrizeFees(grossCents: number) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0) {
    throw new Error("Invalid gross prize amount");
  }
  const administrativeFeeCents = Math.round(grossCents * ADMINISTRATIVE_FEE_RATE);
  const transactionFeeCents = Math.round(grossCents * BANK_TRANSACTION_FEE_RATE);
  return {
    grossCents,
    administrativeFeeCents,
    transactionFeeCents,
    totalFeeCents: administrativeFeeCents + transactionFeeCents,
    netCents: grossCents - administrativeFeeCents - transactionFeeCents,
  };
}


export const LEGACY_NO_FEE_RULE_VERSION = "LEGACY_NO_FEE_V1";
export const CURRENT_PRIZE_FEE_RULE_VERSION = "PRIZE_REDEMPTION_FEES_10_PERCENT_V1";

export type StoredPrizeFeeSnapshot = {
  administrativeFeeCents: number;
  transactionFeeCents: number;
  netCents: number;
  feeRuleVersion: string;
};

/**
 * Preserve the immutable snapshot of prizes already credited before fees
 * were introduced. Uncredited legacy prizes receive the current fee rule
 * when their settlement is first completed.
 */
export function resolvePrizeFeeSnapshot(input: {
  grossCents: number;
  feeRuleVersion: string | null;
  administrativeFeeCents: number;
  transactionFeeCents: number;
  netCents: number;
  credited: boolean;
}): StoredPrizeFeeSnapshot {
  const isLegacy = !input.feeRuleVersion || input.feeRuleVersion === LEGACY_NO_FEE_RULE_VERSION;
  if (!isLegacy) {
    return {
      administrativeFeeCents: input.administrativeFeeCents,
      transactionFeeCents: input.transactionFeeCents,
      netCents: input.netCents,
      feeRuleVersion: input.feeRuleVersion,
    };
  }
  if (input.credited) {
    return {
      administrativeFeeCents: input.administrativeFeeCents,
      transactionFeeCents: input.transactionFeeCents,
      netCents: input.netCents,
      feeRuleVersion: LEGACY_NO_FEE_RULE_VERSION,
    };
  }
  const fees = calculatePrizeFees(input.grossCents);
  return {
    administrativeFeeCents: fees.administrativeFeeCents,
    transactionFeeCents: fees.transactionFeeCents,
    netCents: fees.netCents,
    feeRuleVersion: CURRENT_PRIZE_FEE_RULE_VERSION,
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

  // Each winning title represents exactly one prize. Apply both fees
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
