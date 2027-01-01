import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  try {
    const now = new Date();
    const [available, locked, entries, withdrawals] = await Promise.all([
      authPrisma.ledgerEntry.aggregate({
        where: { userId: user.id, OR: [{ availableAt: null }, { availableAt: { lte: now } }] },
        _sum: { amountCents: true },
      }),
      authPrisma.ledgerEntry.aggregate({
        where: { userId: user.id, availableAt: { gt: now } },
        _sum: { amountCents: true },
      }),
      authPrisma.ledgerEntry.findMany({
        where: { userId: user.id },
        select: {
          id: true, type: true, amountCents: true, productCode: true,
          description: true, availableAt: true, createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
      }),
      authPrisma.withdrawal.findMany({
        where: { userId: user.id },
        select: {
          id: true, amountCents: true, status: true, pixKeyMasked: true,
          providerTransferStatus: true, providerTransferFailureReason: true,
          createdAt: true, updatedAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      }),
    ]);

    return NextResponse.json({
      availableCents: available._sum.amountCents ?? 0,
      lockedCents: locked._sum.amountCents ?? 0,
      entries: entries.map((entry) => ({
        ...entry,
        availableAt: entry.availableAt?.toISOString() ?? null,
        createdAt: entry.createdAt.toISOString(),
      })),
      withdrawals: withdrawals.map((withdrawal) => ({
        ...withdrawal,
        createdAt: withdrawal.createdAt.toISOString(),
        updatedAt: withdrawal.updatedAt.toISOString(),
      })),
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar a carteira do Jogador." }, { status: 500, headers });
  }
}
