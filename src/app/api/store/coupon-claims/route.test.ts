import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

function request(method: "GET" | "POST") {
  return new NextRequest("https://example.test/api/store/coupon-claims", { method });
}

describe("retired store expired-prize claims", () => {
  it("returns gone for historical claim listing", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("sete dias") });
  });

  it("returns gone for any new store claim", async () => {
    const response = await POST(request("POST"));
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("plataforma APE") });
  });
});
