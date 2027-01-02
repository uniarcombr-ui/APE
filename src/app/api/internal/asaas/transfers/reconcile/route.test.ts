import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  attemptUpdateMany: vi.fn(),
  payoutUpdateMany: vi.fn(),
  attemptFindFirst: vi.fn(),
  auditCreate: vi.fn(),
  transaction: vi.fn(),
  findTransfers: vi.fn(),
  processWebhook: vi.fn(),
  numericBatchFindMany: vi.fn(),
  numericBatchUpdateMany: vi.fn(),
  numericRequestUpdateMany: vi.fn(),
  withdrawalFindMany: vi.fn(),
  withdrawalUpdateMany: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authPrisma: {
    couponPayoutTransferAttempt: {
      findMany: mocks.findMany,
      updateMany: mocks.attemptUpdateMany,
      findFirst: mocks.attemptFindFirst,
    },
    couponPayout: { updateMany: mocks.payoutUpdateMany },
    prizePaymentBatch: {
      findMany: mocks.numericBatchFindMany,
      updateMany: mocks.numericBatchUpdateMany,
    },
    prizePaymentRequest: { updateMany: mocks.numericRequestUpdateMany },
    withdrawal: { findMany: mocks.withdrawalFindMany, updateMany: mocks.withdrawalUpdateMany },
    auditEvent: { create: mocks.auditCreate },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/modules/payments/asaas", () => ({
  findAsaasTransfersByExternalReference: mocks.findTransfers,
}));
vi.mock("@/app/api/payments/asaas/transfers/webhook/route", () => ({
  POST: mocks.processWebhook,
}));

import { POST } from "./route";

const reconciliationToken = "r".repeat(40);
const webhookToken = "w".repeat(40);

function request(token = reconciliationToken) {
  return new Request("https://example.test/api/internal/asaas/transfers/reconcile", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  }) as never;
}

function attempt(overrides: Record<string, unknown> = {}) {
  return {
    id: "attempt-1",
    payoutId: "payout-1",
    attemptNumber: 1,
    externalReference: "stable-reference",
    requestedAt: new Date("2026-11-30T12:00:00.000Z"),
    lastReconciledAt: null,
    providerTransferId: null,
    status: "PROCESSING",
    payout: {
      id: "payout-1",
      status: "PROCESSING",
      providerTransferId: null,
      transferAttempts: [],
    },
    ...overrides,
  };
}

describe("Asaas transfer reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ASAAS_RECONCILIATION_TOKEN", reconciliationToken);
    vi.stubEnv("ASAAS_PIX_EXIT_WEBHOOK_TOKEN", webhookToken);
    mocks.findMany.mockResolvedValue([attempt()]);
    mocks.numericBatchFindMany.mockResolvedValue([]);
    mocks.withdrawalFindMany.mockResolvedValue([]);
    mocks.withdrawalUpdateMany.mockResolvedValue({ count: 1 });
    mocks.numericBatchUpdateMany.mockResolvedValue({ count: 1 });
    mocks.numericRequestUpdateMany.mockResolvedValue({ count: 1 });
    mocks.findTransfers.mockResolvedValue([{ id: "provider-transfer-1" }]);
    mocks.attemptFindFirst.mockResolvedValue({ id: "attempt-1" });
    mocks.attemptUpdateMany.mockResolvedValue({ count: 1 });
    mocks.payoutUpdateMany.mockResolvedValue({ count: 1 });
    mocks.auditCreate.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      couponPayoutTransferAttempt: {
        findFirst: mocks.attemptFindFirst,
        updateMany: mocks.attemptUpdateMany,
      },
      couponPayout: { updateMany: mocks.payoutUpdateMany },
      prizePaymentBatch: { updateMany: mocks.numericBatchUpdateMany },
      prizePaymentRequest: { updateMany: mocks.numericRequestUpdateMany },
    }));
    mocks.processWebhook.mockResolvedValue({
      ok: true,
      json: async () => ({ received: true, outcome: "PROCESSING" }),
    });
  });

  it("rejects unauthorized calls before querying payout attempts", async () => {
    const response = await POST(request("invalid"));
    expect(response.status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findTransfers).not.toHaveBeenCalled();
  });

  it("recovers one unlinked provider transfer and reconciles it through canonical webhook handling", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, checked: 1, recovered: 1, errors: 0 });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [
        { lastReconciledAt: { sort: "asc", nulls: "first" } },
        { requestedAt: "asc" },
      ],
      take: 100,
    }));
    expect(mocks.attemptUpdateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { id: "attempt-1", status: { in: ["PROCESSING", "UNKNOWN"] }, lastReconciledAt: null },
      data: expect.objectContaining({ lastReconciledAt: expect.any(Date) }),
    }));
    expect(mocks.findTransfers).toHaveBeenCalledWith({
      externalReference: "stable-reference",
      requestedAt: new Date("2026-11-30T12:00:00.000Z"),
    });
    expect(mocks.attemptUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", providerTransferId: null, status: { in: ["PROCESSING", "UNKNOWN"] } },
      data: expect.objectContaining({ providerTransferId: "provider-transfer-1", provider: "ASAAS" }),
    }));
    expect(mocks.processWebhook).toHaveBeenCalledTimes(1);
    const internalRequest = mocks.processWebhook.mock.calls[0][0] as Request;
    const body = await internalRequest.json();
    expect(body.transfer).toEqual({ id: "provider-transfer-1", externalReference: "stable-reference" });
    expect(internalRequest.headers.get("asaas-access-token")).toBe(webhookToken);
  });

  it("skips an attempt claimed by another concurrent reconciliation worker", async () => {
    mocks.attemptUpdateMany.mockResolvedValueOnce({ count: 0 });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 1, recovered: 0, confirmed: 0, errors: 0 });
    expect(mocks.findTransfers).not.toHaveBeenCalled();
    expect(mocks.processWebhook).not.toHaveBeenCalled();
    expect(mocks.attemptUpdateMany).toHaveBeenCalledTimes(1);
    expect(mocks.attemptUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", status: { in: ["PROCESSING", "UNKNOWN"] }, lastReconciledAt: null },
    }));
  });

  it("marks multiple unlinked provider matches ambiguous and does not guess", async () => {
    mocks.findTransfers.mockResolvedValue([
      { id: "provider-transfer-a" },
      { id: "provider-transfer-b" },
    ]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: false, checked: 1, ambiguous: 1 });
    expect(mocks.attemptUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", providerTransferId: null },
      data: expect.objectContaining({ status: "UNKNOWN", providerStatus: "AMBIGUOUS_PROVIDER_MATCH" }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledTimes(1);
    expect(mocks.processWebhook).not.toHaveBeenCalled();
  });

  it("advances the reconciliation cursor when provider lookup fails", async () => {
    mocks.findTransfers.mockRejectedValueOnce(new Error("temporary provider outage"));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: false, checked: 1, errors: 1 });
    expect(mocks.attemptUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", status: { in: ["PROCESSING", "UNKNOWN"] }, lastReconciledAt: null },
      data: expect.objectContaining({ lastReconciledAt: expect.any(Date) }),
    }));
  });

  it("does not create or resend a transfer when no provider match exists", async () => {
    mocks.findTransfers.mockResolvedValue([]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 1, recovered: 0, confirmed: 0, errors: 0 });
    expect(mocks.processWebhook).not.toHaveBeenCalled();
    expect(mocks.findTransfers).toHaveBeenCalledTimes(1);
  });

  it("excludes transfer IDs already linked to sibling attempts before matching", async () => {
    mocks.findMany.mockResolvedValue([attempt({
      payout: {
        id: "payout-1",
        status: "PROCESSING",
        providerTransferId: "old-transfer",
        transferAttempts: [{ providerTransferId: "old-transfer" }],
      },
    })]);
    mocks.findTransfers.mockResolvedValue([
      { id: "old-transfer" },
      { id: "new-transfer" },
    ]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ recovered: 1, ambiguous: 0 });
    expect(mocks.attemptUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ providerTransferId: "new-transfer" }),
    }));
  });
  it("claims a numeric prize batch before lookup and skips it when another worker already claimed it", async () => {
    mocks.numericBatchFindMany.mockResolvedValue([{
      id: "batch-1", paymentReference: "numeric-ref", providerTransferId: null,
      requestedAt: new Date("2026-11-30T12:00:00.000Z"), netCents: 2500, lastReconciledAt: null,
    }]);
    mocks.numericBatchUpdateMany.mockResolvedValueOnce({ count: 0 });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 2, recovered: 1, errors: 0 });
    expect(mocks.numericBatchFindMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [
        { lastReconciledAt: { sort: "asc", nulls: "first" } },
        { requestedAt: "asc" },
        { id: "asc" },
      ],
    }));
    expect(mocks.numericBatchUpdateMany).toHaveBeenCalledWith({
      where: { id: "batch-1", status: "PROCESSING", lastReconciledAt: null },
      data: { lastReconciledAt: expect.any(Date) },
    });
    expect(mocks.findTransfers).not.toHaveBeenCalledWith(expect.objectContaining({ externalReference: "numeric-ref" }));
  });

  it("claims a wallet withdrawal before lookup and skips it when another worker already claimed it", async () => {
    mocks.withdrawalFindMany.mockResolvedValue([{
      id: "withdrawal-1", paymentReference: "withdrawal-ref", providerTransferId: null,
      transferRequestedAt: new Date("2026-11-30T12:00:00.000Z"), lastReconciledAt: null,
    }]);
    mocks.withdrawalUpdateMany.mockResolvedValueOnce({ count: 0 });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 2, recovered: 1, errors: 0 });
    expect(mocks.withdrawalFindMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [
        { lastReconciledAt: { sort: "asc", nulls: "first" } },
        { transferRequestedAt: "asc" },
        { id: "asc" },
      ],
    }));
    expect(mocks.withdrawalUpdateMany).toHaveBeenCalledWith({
      where: { id: "withdrawal-1", status: "PROCESSING", lastReconciledAt: null },
      data: { lastReconciledAt: expect.any(Date) },
    });
    expect(mocks.findTransfers).not.toHaveBeenCalledWith(expect.objectContaining({ externalReference: "withdrawal-ref" }));
  });

});