import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  const page = Number(request.nextUrl.searchParams.get("page") ?? "1");
  if (!Number.isSafeInteger(page) || page < 1) {
    return NextResponse.json({ error: "Página inválida." }, { status: 400, headers });
  }

  try {
    const where = { cashierId: user.id, productCode: "SUPER_SENA" };
    const [total, charges, pendingCount] = await Promise.all([
      authPrisma.cashierRemittanceCharge.count({ where }),
      authPrisma.cashierRemittanceCharge.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * 20,
        take: 20,
        select: {
          id: true, settlementId: true, amountCents: true, status: true,
          provider: true, providerStatus: true, pixCopyPaste: true,
          pixQrCodeBase64: true, pixTicketUrl: true, createdAt: true,
          confirmedAt: true, manuallyConfirmedAt: true,
        },
      }),
      authPrisma.cashierRemittanceCharge.count({ where: { ...where, status: "PENDING" } }),
    ]);
    return NextResponse.json({
      charges: charges.map((charge) => ({
        ...charge,
        createdAt: charge.createdAt.toISOString(),
        confirmedAt: charge.confirmedAt?.toISOString() ?? null,
        manuallyConfirmedAt: charge.manuallyConfirmedAt?.toISOString() ?? null,
      })),
      pagination: { page, pageSize: 20, total, totalPages: Math.ceil(total / 20) },
      superSenaBlocked: pendingCount > 0,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as cobranças do Super Sena." }, { status: 500, headers });
  }
}
