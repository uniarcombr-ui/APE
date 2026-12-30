import { describe, expect, it, vi } from "vitest";
import { recordUnexpectedExternalRefund } from "./record-unexpected-refund";

function makePrisma(prior: { id: string } | null) {
  const calls: string[] = [];
  const tx = {
    $queryRaw: vi.fn(async () => { calls.push("lock"); return []; }),
    auditEvent: {
      findFirst: vi.fn(async () => { calls.push("find"); return prior; }),
      create: vi.fn(async () => { calls.push("create"); return { id: "audit-1" }; }),
    },
  };
  return {
    calls,
    tx,
    prisma: {
      $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<void>, options: unknown) => {
        expect(options).toMatchObject({ isolationLevel: "Serializable" });
        return callback(tx);
      }),
    },
  };
}

describe("recordUnexpectedExternalRefund", () => {
  it("locks the purchase and payment before checking for an existing incident", async () => {
    const { prisma, tx, calls } = makePrisma(null);
    await recordUnexpectedExternalRefund(prisma as never, {
      purchaseId: "purchase-1",
      paymentId: "payment-1",
      providerStatus: "refunded",
      source: "webhook",
    });
    expect(calls).toEqual(["lock", "find", "create"]);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.auditEvent.findFirst).toHaveBeenCalledWith({
      where: {
        action: "UNEXPECTED_EXTERNAL_REFUND_REPORTED",
        entityType: "Purchase",
        entityId: "purchase-1",
      },
      select: { id: true },
    });
    expect(tx.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "UNEXPECTED_EXTERNAL_REFUND_REPORTED",
        entityType: "Purchase",
        entityId: "purchase-1",
        metadata: expect.objectContaining({
          paymentId: "payment-1",
          providerStatus: "refunded",
          source: "webhook",
        }),
      }),
    });
  });

  it("does not create a duplicate incident when the serialized check finds one", async () => {
    const { prisma, tx, calls } = makePrisma({ id: "audit-existing" });
    await recordUnexpectedExternalRefund(prisma as never, {
      purchaseId: "purchase-1",
      paymentId: "payment-1",
      providerStatus: "refunded",
      source: "status_fallback",
    });
    expect(calls).toEqual(["lock", "find"]);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.auditEvent.create).not.toHaveBeenCalled();
  });
});
