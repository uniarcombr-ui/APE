import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  processDueSuperSenaCashierClosures: vi.fn(),
  processSuperSenaRemittanceCharges: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ authPrisma: {} }));
vi.mock("@/modules/automatic-cashier-settlement", () => mocks);

import { POST } from "./route";

function request(authorization?: string) {
  return new NextRequest("https://example.test/api/internal/cashier-settlement", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });
}

describe("POST internal cashier settlement worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CASHIER_SETTLEMENT_SECRET = "x".repeat(40);
    mocks.processDueSuperSenaCashierClosures.mockResolvedValue({
      cashiersChecked: 1, settlementsCreated: 1, commissionsCredited: 1, failures: 0,
    });
    mocks.processSuperSenaRemittanceCharges.mockResolvedValue({
      ordersCreated: 1, ordersFailed: 0, checked: 1, confirmed: 1, reconciliationFailures: 0,
    });
  });

  it("rejects missing or invalid worker credentials", async () => {
    expect((await POST(request())).status).toBe(401);
    expect((await POST(request("Bearer wrong"))).status).toBe(401);
    expect(mocks.processDueSuperSenaCashierClosures).not.toHaveBeenCalled();
  });

  it("runs the daily close and remittance reconciliation", async () => {
    const response = await POST(request("Bearer " + process.env.CASHIER_SETTLEMENT_SECRET));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      closures: { settlementsCreated: 1 },
      remittances: { confirmed: 1 },
    });
    expect(mocks.processDueSuperSenaCashierClosures).toHaveBeenCalledOnce();
    expect(mocks.processSuperSenaRemittanceCharges).toHaveBeenCalledOnce();
  });

  it("reports partial failures without hiding the other worker result", async () => {
    mocks.processDueSuperSenaCashierClosures.mockRejectedValue(new Error("database unavailable"));
    const response = await POST(request("Bearer " + process.env.CASHIER_SETTLEMENT_SECRET));
    expect(response.status).toBe(207);
    expect(await response.json()).toMatchObject({
      ok: false,
      closures: null,
      remittances: { confirmed: 1 },
      errors: ["settlements: database unavailable"],
    });
  });
});
