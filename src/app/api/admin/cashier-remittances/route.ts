import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const admin = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!admin) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (admin.role !== "ADMIN" || admin.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  const productCode = request.nextUrl.searchParams.get("productCode") ?? "SUPER_SENA";
  if (productCode !== "SUPER_SENA" && productCode !== "PIX_PREMIO") {
    return NextResponse.json({ error: "Produto inválido." }, { status: 400, headers });
  }

  try {
    const charges = await authPrisma.cashierRemittanceCharge.findMany({
      where: { productCode, status: "PENDING" },
      include: {
        settlement: {
          select: { id: true, settledAt: true, periodStartAt: true, cashSalesCents: true, commissionCents: true },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    const cashierIds = [...new Set(charges.map((charge) => charge.cashierId))];
    const cashiers = await authPrisma.user.findMany({
      where: { id: { in: cashierIds }, role: "CASHIER" },
      select: { id: true, username: true, fullName: true },
    });
    const cashierById = new Map(cashiers.map((cashier) => [cashier.id, cashier]));
    return NextResponse.json({
      charges: charges.map((charge) => ({
        id: charge.id,
        cashierId: charge.cashierId,
        cashier: cashierById.get(charge.cashierId) ?? null,
        productCode: charge.productCode,
        provider: charge.provider,
        providerOrderId: charge.providerOrderId,
        amountCents: charge.amountCents,
        status: charge.status,
        pixCopyPaste: charge.pixCopyPaste,
        pixQrCodeBase64: charge.pixQrCodeBase64,
        pixTicketUrl: charge.pixTicketUrl,
        createdAt: charge.createdAt.toISOString(),
        settlement: {
          ...charge.settlement,
          settledAt: charge.settlement.settledAt.toISOString(),
          periodStartAt: charge.settlement.periodStartAt.toISOString(),
        },
      })),
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar os repasses pendentes." }, { status: 500, headers });
  }
}
