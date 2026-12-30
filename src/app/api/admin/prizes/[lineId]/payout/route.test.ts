import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

describe("admin numeric prize payout route", () => {
  it("blocks manual confirmation of a transfer performed outside the platform", async () => {
    const request = new NextRequest(
      "https://app.example.test/api/admin/prizes/line_12345678/payout",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) },
    );

    const response = await POST(request);

    expect(response.status).toBe(410);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      code: "PRIZE_PROVIDER_TRANSFER_REQUIRED",
    });
  });
});
