import { NextRequest, NextResponse } from "next/server";
import { authPrisma } from "@/lib/auth/session";
import { calculatePrizeFees } from "@/domain/prize-fees";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, public, max-age=0" };

type RouteContext = { params: Promise<{ publicCode: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { publicCode } = await context.params;
  if (!/^[A-Za-z0-9_-]{24}$/.test(publicCode)) {
    return NextResponse.json({ error: "Cupom não encontrado." }, { status: 404, headers });
  }

  try {
    const coupon = await authPrisma.coupon.findUnique({
      where: { publicCode },
      select: {
        publicCode: true,
        status: true,
        prizeAmountCents: true,
        customerRedemptionDeadline: true,
        batch: { select: { status: true, prizePerWinnerCents: true } },
      },
    });
    if (!coupon) return NextResponse.json({ error: "Cupom não encontrado." }, { status: 404, headers });

    const grossAmountCents = coupon.prizeAmountCents ?? coupon.batch.prizePerWinnerCents;
    const feeBreakdown = grossAmountCents && grossAmountCents > 0 ? calculatePrizeFees(grossAmountCents) : null;

    return NextResponse.json({
      coupon: {
        code: coupon.publicCode,
        prizeAmountCents: grossAmountCents,
        redemptionFees: feeBreakdown ? {
          grossAmountCents: feeBreakdown.grossCents,
          administrativeFeeCents: feeBreakdown.administrativeFeeCents,
          transactionFeeCents: feeBreakdown.transactionFeeCents,
          totalFeeCents: feeBreakdown.totalFeeCents,
          netAmountCents: feeBreakdown.netCents,
          feeRuleVersion: "PRIZE_REDEMPTION_FEES_10_PERCENT_V1",
        } : null,
        status: coupon.status,
        redemptionDeadline: coupon.customerRedemptionDeadline?.toISOString() ?? null,
        batchStatus: coupon.batch.status,
      },
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar o cupom agora. Tente novamente." }, { status: 500, headers });
  }
}
