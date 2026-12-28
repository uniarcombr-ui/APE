import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { authPrisma } from "@/lib/auth/session";
import {
  processDueSuperSenaCashierClosures,
  processSuperSenaRemittanceCharges,
} from "@/modules/automatic-cashier-settlement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function safeSecretMatch(actual: string | null, expected: string): boolean {
  if (!actual) return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(`Bearer ${expected}`);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Protected daily cashier-close and remittance reconciliation worker. */
export async function POST(request: NextRequest) {
  const secret = process.env.CASHIER_SETTLEMENT_SECRET;
  if (!secret || secret.length < 32 || !safeSecretMatch(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const now = new Date();
  let closures;
  let remittances;
  const errors: string[] = [];

  try {
    closures = await processDueSuperSenaCashierClosures(authPrisma, now);
  } catch (error) {
    errors.push("settlements: " + (error instanceof Error ? error.message : String(error)));
  }

  try {
    remittances = await processSuperSenaRemittanceCharges(authPrisma, now);
  } catch (error) {
    errors.push("remittances: " + (error instanceof Error ? error.message : String(error)));
  }

  const failed = errors.length > 0 || (closures?.failures ?? 0) > 0 ||
    (remittances?.ordersFailed ?? 0) > 0 || (remittances?.reconciliationFailures ?? 0) > 0;

  return NextResponse.json({
    ok: !failed,
    closures: closures ?? null,
    remittances: remittances ?? null,
    errors,
    checkedAt: now.toISOString(),
  }, {
    status: failed ? 207 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
