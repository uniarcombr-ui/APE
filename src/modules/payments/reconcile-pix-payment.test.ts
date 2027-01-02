import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getVerifiedPixOrder: vi.fn(),
  classifyPixOrderStatus: vi.fn(),
  confirmPixPayment: vi.fn(),
  recordUnexpectedExternalRefund: vi.fn(),
  cancelPendingPixPurchase: vi.fn(),
}));
vi.mock("@/modules/payments/mercado-pago", () => ({
  getVerifiedPixOrder: mocks.getVerifiedPixOrder,
  classifyPixOrderStatus: mocks.classifyPixOrderStatus,
}));
vi.mock("@/modules/payments/confirm-payment", () => ({ confirmPixPayment: mocks.confirmPixPayment }));
vi.mock("@/modules/payments/record-unexpected-refund", () => ({ recordUnexpectedExternalRefund: mocks.recordUnexpectedExternalRefund }));
vi.mock("@/modules/payments/cancel-pending-pix-purchase", () => ({ cancelPendingPixPurchase: mocks.cancelPendingPixPurchase }));

import { reconcilePixPaymentFromProvider } from "./reconcile-pix-payment";

function makePrisma(provider = "MERCADO_PAGO") {
  return {
    payment: {
      findUnique: vi.fn().mockResolvedValue({
        id: "payment-1", purchaseId: "purchase-1", provider,
        providerPaymentId: "order-1", amountCents: 200, status: "PENDING",
        purchase: { totalCents: 200, status: "PENDING_PAYMENT", productCode: "SUPER_SENA" },
      }),
      update: vi.fn().mockResolvedValue({}),
    },
  };
}

describe("reconcilePixPaymentFromProvider (Mercado Pago)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getVerifiedPixOrder.mockResolvedValue({
      orderId: "order-1", status: "processed", statusDetail: "accredited",
      externalReference: "ape_super_sena_purchase_purchase-1", currency: "BRL",
      amountCents: 200, paymentStatus: "processed", paymentAmountCents: 200,
      paymentMethodId: "pix", paymentMethodType: "bank_transfer",
    });
    mocks.classifyPixOrderStatus.mockReturnValue({
      providerStatus: "processed", normalizedStatus: "processed", approved: true,
    });
    mocks.confirmPixPayment.mockResolvedValue({ outcome: "confirmed" });
  });

  it("confirms only a canonical Mercado Pago Pix order matching reference and amount", async () => {
    const prisma = makePrisma();
    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1")).resolves.toBe("confirmed");
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: "payment-1" },
      data: { providerStatus: "processed", providerStatusDetail: "accredited" },
    });
    expect(mocks.confirmPixPayment).toHaveBeenCalledWith(prisma, {
      paymentId: "payment-1", providerStatus: "processed", providerStatusDetail: "accredited",
    });
  });

  it("validates the Pix Prêmio-specific external reference before confirmation", async () => {
    const prisma = makePrisma();
    (prisma.payment.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "payment-1", purchaseId: "purchase-1", provider: "MERCADO_PAGO",
      providerPaymentId: "order-1", amountCents: 500, status: "PENDING",
      purchase: { totalCents: 500, status: "PENDING_PAYMENT", productCode: "PIX_PREMIO" },
    });
    mocks.getVerifiedPixOrder.mockResolvedValue({
      orderId: "order-1", status: "processed", statusDetail: "accredited",
      externalReference: "ape_pix_premio_purchase_purchase-1", currency: "BRL",
      amountCents: 500, paymentStatus: "processed", paymentAmountCents: 500,
      paymentMethodId: "pix", paymentMethodType: "bank_transfer",
    });
    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1")).resolves.toBe("confirmed");
    expect(mocks.confirmPixPayment).toHaveBeenCalledTimes(1);

    mocks.confirmPixPayment.mockClear();
    mocks.getVerifiedPixOrder.mockResolvedValue({
      orderId: "order-1", status: "processed", statusDetail: "accredited",
      externalReference: "ape_super_sena_purchase_purchase-1", currency: "BRL",
      amountCents: 500, paymentStatus: "processed", paymentAmountCents: 500,
      paymentMethodId: "pix", paymentMethodType: "bank_transfer",
    });
    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1"))
      .rejects.toThrow("Mercado Pago order does not match the pending Pix purchase");
    expect(mocks.confirmPixPayment).not.toHaveBeenCalled();
  });

  it("leaves the purchase pending when Mercado Pago has not accredited the Pix", async () => {
    const prisma = makePrisma();
    mocks.classifyPixOrderStatus.mockReturnValue({
      providerStatus: "created", normalizedStatus: "created", approved: false,
    });
    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1")).resolves.toBe("still_pending");
    expect(mocks.confirmPixPayment).not.toHaveBeenCalled();
  });

  it("rejects an order with a mismatched amount or external reference", async () => {
    const prisma = makePrisma();
    mocks.getVerifiedPixOrder.mockResolvedValue({
      orderId: "order-1", status: "processed", statusDetail: "accredited",
      externalReference: "another-purchase", currency: "BRL", amountCents: 200,
      paymentStatus: "processed", paymentAmountCents: 200,
      paymentMethodId: "pix", paymentMethodType: "bank_transfer",
    });
    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1"))
      .rejects.toThrow("Mercado Pago order does not match the pending Pix purchase");
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(mocks.confirmPixPayment).not.toHaveBeenCalled();
  });


  it("records a provider refund as an incident in status fallback without reversing the purchase", async () => {
    const prisma = makePrisma();
    mocks.getVerifiedPixOrder.mockResolvedValue({
      orderId: "order-1", status: "refunded", statusDetail: "refunded",
      externalReference: "ape_super_sena_purchase_purchase-1", currency: "BRL",
      amountCents: 200, paymentStatus: "processed", paymentAmountCents: 200,
      paymentMethodId: "pix", paymentMethodType: "bank_transfer",
    });
    mocks.classifyPixOrderStatus.mockReturnValue({
      providerStatus: "refunded", normalizedStatus: "refunded", approved: false,
    });

    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1")).resolves.toBe("terminal");

    expect(mocks.recordUnexpectedExternalRefund).toHaveBeenCalledWith(prisma, {
      purchaseId: "purchase-1", paymentId: "payment-1",
      providerStatus: "refunded", source: "status_fallback",
    });
    expect(mocks.confirmPixPayment).not.toHaveBeenCalled();
    expect(mocks.cancelPendingPixPurchase).not.toHaveBeenCalled();
  });

  it("does not reconcile records from any other provider", async () => {
    const prisma = makePrisma("LEGACY");
    await expect(reconcilePixPaymentFromProvider(prisma as never, "payment-1")).resolves.toBe("not_pending");
    expect(mocks.getVerifiedPixOrder).not.toHaveBeenCalled();
  });
});
