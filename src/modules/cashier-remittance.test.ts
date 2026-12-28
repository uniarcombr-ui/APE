import { describe, expect, it, vi } from "vitest";
import { settleCashierRemittance } from "./cashier-remittance";

function fixture(status = "PENDING", amountCents = 50000) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: "charge-1" }]),
    cashierRemittanceCharge: {
      findUnique: vi.fn().mockResolvedValue({
        id: "charge-1", settlementId: "settlement-1", cashierId: "cashier-1",
        productCode: "SUPER_SENA", provider: "MERCADO_PAGO", amountCents, status,
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ledgerEntry: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    auditEvent: { create: vi.fn().mockResolvedValue({ id: "audit-1" }) },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
  };
  return { tx, prisma };
}

describe("settleCashierRemittance", () => {
  it("requires exact integral amount for in-person confirmation", async () => {
    const { prisma, tx } = fixture();
    await expect(settleCashierRemittance(prisma as never, "charge-1", {
      source: "MANUAL", adminId: "admin-1", receivedAmountCents: 49999,
    })).rejects.toThrow("CASHIER_REMITTANCE_AMOUNT_MISMATCH");
    expect(tx.cashierRemittanceCharge.updateMany).not.toHaveBeenCalled();
    expect(tx.ledgerEntry.updateMany).not.toHaveBeenCalled();
  });

  it("releases only the commission already linked to the settled Super Sena closing", async () => {
    const { prisma, tx } = fixture();
    const result = await settleCashierRemittance(prisma as never, "charge-1", {
      source: "MANUAL", adminId: "admin-1", receivedAmountCents: 50000, reference: "recibo presencial",
    });

    expect(result).toMatchObject({ outcome: "paid", chargeId: "charge-1", releasedCommissionEntries: 1 });
    expect(tx.cashierRemittanceCharge.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "charge-1", status: "PENDING", amountCents: 50000 },
      data: expect.objectContaining({ status: "PAID", confirmedById: "admin-1" }),
    }));
    expect(tx.ledgerEntry.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        settlementId: "settlement-1", productCode: "SUPER_SENA",
        type: "CASHIER_COMMISSION_CREDIT", availableAt: { not: null },
      },
      data: { availableAt: expect.any(Date) },
    }));
    expect(tx.auditEvent.create).toHaveBeenCalledOnce();
  });

  it("does not create another commission credit when a charge is already paid", async () => {
    const { prisma, tx } = fixture("PAID");
    const result = await settleCashierRemittance(prisma as never, "charge-1", {
      source: "MANUAL", adminId: "admin-1", receivedAmountCents: 50000,
    });
    expect(result).toMatchObject({ outcome: "already_paid" });
    expect(tx.ledgerEntry.updateMany).not.toHaveBeenCalled();
  });
});
