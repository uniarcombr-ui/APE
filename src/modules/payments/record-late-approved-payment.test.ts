import { describe, expect, it, vi } from "vitest";
import { recordLateApprovedPayment } from "./record-late-approved-payment";

describe("recordLateApprovedPayment", () => {
  it("locks the purchase and payment before checking for an existing reconciliation event", async () => {
    const calls: string[] = [];
    const tx = {
      $queryRaw: vi.fn(async () => { calls.push("lock"); return []; }),
      auditEvent: {
        findFirst: vi.fn(async () => { calls.push("find"); return null; }),
        create: vi.fn(async () => { calls.push("create"); return { id: "audit-1" }; }),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (value: typeof tx) => Promise<void>) => callback(tx)),
    } as never;

    await recordLateApprovedPayment(prisma, {
      purchaseId: "purchase-1",
      paymentId: "payment-1",
      providerStatus: "processed",
      providerStatusDetail: "accredited",
    });

    expect(calls).toEqual(["lock", "find", "create"]);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.auditEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "PIX_PAYMENT_APPROVED_AFTER_PURCHASE_TERMINAL",
        entityId: "purchase-1",
      }),
    }));
  });

  it("does not create a second event after the serialized check finds one", async () => {
    const tx = {
      $queryRaw: vi.fn(async () => []),
      auditEvent: {
        findFirst: vi.fn(async () => ({ id: "audit-existing" })),
        create: vi.fn(),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (callback: (value: typeof tx) => Promise<void>) => callback(tx)),
    } as never;

    await recordLateApprovedPayment(prisma, {
      purchaseId: "purchase-1",
      paymentId: "payment-1",
      providerStatus: "processed",
      providerStatusDetail: "accredited",
    });

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.auditEvent.create).not.toHaveBeenCalled();
  });
});
