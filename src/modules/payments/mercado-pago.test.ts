import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyPixOrderStatus, createCashierRemittancePixOrder, createPixOrder, parseVerifiedPixOrder, syntheticPayerEmail, verifyMercadoPagoWebhookSignature } from "./mercado-pago";

describe("Mercado Pago webhook signature", () => {
  const secret = "test-webhook-secret";
  const dataId = "order-123";
  const requestId = "request-456";
  const nowMs = Date.now();
  const timestamp = String(Math.floor(nowMs / 1000));
  const manifest = `id:${dataId};request-id:${requestId};ts:${timestamp};`;
  const v1 = createHmac("sha256", secret).update(manifest).digest("hex");
  const signatureHeader = `ts=${timestamp},v1=${v1}`;

  it("accepts a matching signature within the timestamp window", () => {
    expect(verifyMercadoPagoWebhookSignature({
      dataId, requestId, signatureHeader, secret, nowMs,
    })).toBe(true);
  });

  it("rejects a modified resource ID", () => {
    expect(verifyMercadoPagoWebhookSignature({
      dataId: "order-other", requestId, signatureHeader, secret, nowMs,
    })).toBe(false);
  });

  it("rejects a modified request ID", () => {
    expect(verifyMercadoPagoWebhookSignature({
      dataId, requestId: "request-other", signatureHeader, secret, nowMs,
    })).toBe(false);
  });

  it("rejects malformed signatures and stale timestamps", () => {
    expect(verifyMercadoPagoWebhookSignature({
      dataId, requestId, signatureHeader: "ts=bad,v1=not-a-signature", secret, nowMs,
    })).toBe(false);
    expect(verifyMercadoPagoWebhookSignature({
      dataId, requestId, signatureHeader, secret, nowMs: nowMs + 6 * 60 * 1000,
    })).toBe(false);
  });
});


describe("Mercado Pago order parsing", () => {
  it("parses the order, Pix copy-and-paste and amounts into integer cents", () => {
    expect(parseVerifiedPixOrder({
      id: "order-123",
      status: "processed",
      status_detail: "accredited",
      total_amount: "12.50",
      currency: "BRL",
      external_reference: "ape_super_sena_purchase_purchase123",
      transactions: {
        payments: [{
          amount: "12.50",
          paid_amount: "12.50",
          status: "approved",
          payment_method: {
            id: "pix",
            type: "bank_transfer",
            qr_code: "000201pix-copy-paste",
            qr_code_base64: "aGVsbG8=",
            ticket_url: "https://example.invalid/ticket",
          },
        }],
      },
    })).toMatchObject({
      orderId: "order-123",
      status: "processed",
      statusDetail: "accredited",
      qrCode: "000201pix-copy-paste",
      qrCodeBase64: "aGVsbG8=",
      externalReference: "ape_super_sena_purchase_purchase123",
      currency: "BRL",
      amountCents: 1250,
      paymentStatus: "approved",
      paymentAmountCents: 1250,
      paymentMethodId: "pix",
      paymentMethodType: "bank_transfer",
    });
  });

  it("uses the amount actually paid instead of only the requested amount", () => {
    const order = parseVerifiedPixOrder({
      id: "order-partial",
      status: "processed",
      total_amount: "12.50",
      total_paid_amount: "10.00",
      currency: "BRL",
      transactions: { payments: [{ amount: "12.50", paid_amount: "10.00", payment_method: { id: "pix", type: "bank_transfer" } }] },
    });
    expect(order.amountCents).toBe(1250);
    expect(order.paymentAmountCents).toBe(1000);
  });

  it("does not treat the requested payment amount as proof of the amount actually paid", () => {
    const order = parseVerifiedPixOrder({
      id: "order-without-paid-amount",
      status: "processed",
      status_detail: "accredited",
      total_amount: "50.00",
      currency: "BRL",
      transactions: { payments: [{ amount: "50.00", status: "processed", payment_method: { id: "pix", type: "bank_transfer" } }] },
    });
    expect(order.amountCents).toBe(5000);
    expect(order.paymentAmountCents).toBeNull();
  });

  it("uses a deterministic synthetic payer email for any authenticated payer", () => {
    const originalDomain = process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN;
    delete process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN;
    try {
      const first = syntheticPayerEmail("seller-123");
      expect(first).toBe(syntheticPayerEmail("seller-123"));
      expect(first).toMatch(/^pagador-[a-f0-9]{20}@meuvalepix\.com\.br$/);
      expect(first).not.toContain("seller-123");
    } finally {
      if (originalDomain === undefined) delete process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN;
      else process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN = originalDomain;
    }
  });

  it("rejects an invalid synthetic payer email domain", () => {
    const originalDomain = process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN;
    process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN = "not a domain";
    try {
      expect(() => syntheticPayerEmail("seller-123")).toThrow("MERCADOPAGO_PAYER_EMAIL_DOMAIN is invalid");
    } finally {
      if (originalDomain === undefined) delete process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN;
      else process.env.MERCADOPAGO_PAYER_EMAIL_DOMAIN = originalDomain;
    }
  });
});


describe("Mercado Pago order status classification", () => {
  it("requires a processed order, processed Pix transaction, and accredited detail", () => {
    expect(classifyPixOrderStatus({ status: "processed", paymentStatus: "processed", statusDetail: "accredited" })).toMatchObject({
      providerStatus: "processed",
      normalizedStatus: "processed",
      approved: true,
    });
    expect(classifyPixOrderStatus({ status: "created", paymentStatus: "processed", statusDetail: "accredited" }).approved).toBe(false);
    expect(classifyPixOrderStatus({ status: "processed", paymentStatus: "pending", statusDetail: "accredited" }).approved).toBe(false);
    expect(classifyPixOrderStatus({ status: "processed", paymentStatus: "processed", statusDetail: "pending" }).approved).toBe(false);
  });

  it("does not mistake a refunded order for an approved payment", () => {
    expect(classifyPixOrderStatus({ status: "refunded", paymentStatus: "processed", statusDetail: "accredited" })).toMatchObject({
      providerStatus: "refunded",
      normalizedStatus: "refunded",
      approved: false,
    });
  });
  it("recognizes a refunded transaction even if the order still reports processed", () => {
    expect(classifyPixOrderStatus({
      status: "processed",
      paymentStatus: "refunded",
      statusDetail: "accredited",
    })).toMatchObject({
      providerStatus: "refunded",
      normalizedStatus: "refunded",
      approved: false,
    });
  });

});


describe("Mercado Pago Pix order creation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns and preserves the provider order ID when QR data is not ready yet", async () => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "test-access-token");
    vi.stubEnv("MERCADOPAGO_PAYER_EMAIL_DOMAIN", "meuvalepix.com.br");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "order-created-without-qr",
        status: "created",
        total_amount: "1.00",
        currency: "BRL",
        transactions: { payments: [{ amount: "1.00", payment_method: { id: "pix", type: "bank_transfer" } }] },
      }),
    }));

    const checkout = await createPixOrder({
      purchaseId: "purchase-123",
      paymentIdempotencyKey: "stable-payment-key-123",
      payerId: "seller-123",
      amountCents: 100,
    });

    expect(checkout).toMatchObject({
      orderId: "order-created-without-qr",
      status: "created",
      qrCode: null,
    });
  });
});

describe("Mercado Pago cashier remittance order creation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses a settlement-specific external reference and stable idempotency key", async () => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "test-access-token");
    vi.stubEnv("MERCADOPAGO_PAYER_EMAIL_DOMAIN", "meuvalepix.com.br");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "remittance-order-123",
        status: "created",
        total_amount: "125.00",
        currency: "BRL",
        external_reference: "ape_cashier_remittance_settlement-123",
        transactions: { payments: [{ amount: "125.00", payment_method: { id: "pix", type: "bank_transfer" } }] },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const checkout = await createCashierRemittancePixOrder({
      settlementId: "settlement-123",
      cashierId: "cashier-123",
      idempotencyKey: "cashier-remittance-settlement-123",
      amountCents: 12500,
    });

    expect(checkout).toMatchObject({ orderId: "remittance-order-123", status: "created" });
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.mercadopago.com/v1/orders");
    expect((options.headers as Record<string, string>)["X-Idempotency-Key"]).toBe("cashier-remittance-settlement-123");
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({
      total_amount: "125.00",
      external_reference: "ape_cashier_remittance_settlement-123",
      transactions: { payments: [{ amount: "125.00", payment_method: { id: "pix", type: "bank_transfer" } }] },
    });
    expect(body.payer.email).toMatch(/^pagador-[a-f0-9]{20}@meuvalepix\.com\.br$/);
  });

  it("rejects zero-value or malformed remittance requests before contacting Mercado Pago", async () => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "test-access-token");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(createCashierRemittancePixOrder({
      settlementId: "settlement-123", cashierId: "cashier-123",
      idempotencyKey: "stable-key", amountCents: 0,
    })).rejects.toThrow("Invalid cashier remittance order");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
