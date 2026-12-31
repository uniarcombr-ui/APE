import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  SESSION_COOKIE: "meu_vale_pix_session",
  authPrisma: {},
}));
import { GET, PUT } from "./route";

function request(method = "GET") {
  return new NextRequest("https://example.test/api/admin/prize-rules", {
    method,
    headers: { cookie: "meu_vale_pix_session=session-token" },
  });
}

describe("admin prize rules API is read-only", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "admin-1", role: "ADMIN", mustChangePassword: false });
  });

  it("returns the approved fixed multipliers to the General Administrator", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      multipliers: { tens: 20, hundreds: 200, milhar: 2000, quina: 20000, sena: 200000 },
      editable: false,
    });
  });

  it("rejects unauthenticated and non-admin users", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    mocks.getSessionUser.mockResolvedValue({ id: "player", role: "PLAYER", mustChangePassword: false });
    expect((await GET(request())).status).toBe(403);
  });

  it("does not allow administrators to update multipliers", async () => {
    const response = await PUT();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    expect(await response.json()).toEqual({
      error: "Os multiplicadores da Super Sena são fixos e não podem ser alterados pelo painel administrativo.",
    });
  });
});
