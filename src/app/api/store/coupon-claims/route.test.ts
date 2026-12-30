import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findStore: vi.fn(),
  findCoupons: vi.fn(),
  findPix: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  authPrisma: {
    store: { findUnique: mocks.findStore },
    coupon: { findMany: mocks.findCoupons, findFirst: mocks.findCoupon },
    storePixKey: { findUnique: mocks.findPix },
  },
  SESSION_COOKIE: "session",
}));
import { GET, POST } from "./route";
import { NextRequest } from "next/server";

describe("store expired coupon claims", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({
      id: "store-admin-1", role: "STORE_ADMIN", status: "ACTIVE", mustChangePassword: false,
    });
    mocks.findStore.mockResolvedValue({ id: "store-1", status: "ACTIVE" });
    mocks.findCoupons.mockResolvedValue([]);
    mocks.findPix.mockResolvedValue({ keyMasked: "lo***@example.test", keyType: "EMAIL", validatedAt: new Date() });
  });

  function request(method: "GET" | "POST", body?: unknown, origin = "https://app.example.test") {
    return new NextRequest("https://app.example.test/api/store/coupon-claims", {
      method,
      headers: { host: "app.example.test", origin, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }

  it("lists only coupons and Pix key metadata for the authenticated store", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(mocks.findStore).toHaveBeenCalledWith({
      where: { adminUserId: "store-admin-1" }, select: { id: true, status: true },
    });
    expect(mocks.findCoupons).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        storeId: "store-1",
        status: { in: ["STORE_CLAIMABLE", "STORE_REDEEMED"] },
        batch: { prizeRuleVersion: { in: [3, 4] } },
      },
    }));
    expect(await response.json()).toMatchObject({
      storePix: { validated: true, destinationMasked: "lo***@example.test" },
      coupons: [],
    });
  });

  it("rejects new store claims after the seven-day prize expiration", async () => {
    const response = await POST(request("POST", { couponId: "coupon-1" }));
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("sete dias"),
    });
  });

  it("rejects a cashier account from the store-admin claim area", async () => {
    mocks.getSessionUser.mockResolvedValueOnce({
      id: "cashier-1", role: "CASHIER", status: "ACTIVE", mustChangePassword: false,
    });
    const response = await GET(request("GET"));
    expect(response.status).toBe(403);
    expect(mocks.findStore).not.toHaveBeenCalled();
  });

  it("requires same-origin protection before a payout request", async () => {
    const response = await POST(request("POST", { couponId: "coupon-1" }, "https://attacker.example"));
    expect(response.status).toBe(403);
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
  });

  it("does not start a payout for a coupon not released to this store", async () => {
    mocks.findCoupon.mockResolvedValueOnce(null);
    const response = await POST(request("POST", { couponId: "coupon-1" }));
    expect(response.status).toBe(404);
  });
});
