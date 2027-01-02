import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { requestWalletWithdrawal } from "@/modules/wallet/request-withdrawal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["https:", "http:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

function cashierOnly(role: string, mustChangePassword: boolean) {
  return role === "CASHIER" && !mustChangePassword;
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (!cashierOnly(user.role, user.mustChangePassword)) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  try {
    const now = new Date();
    const [available, locked, withdrawals, commissionEntries, owner] = await Promise.all([
      authPrisma.ledgerEntry.aggregate({
        where: { userId: user.id, OR: [{ availableAt: null }, { availableAt: { lte: now } }] },
        _sum: { amountCents: true },
      }),
      authPrisma.ledgerEntry.aggregate({
        where: { userId: user.id, availableAt: { gt: now } },
        _sum: { amountCents: true },
      }),
      authPrisma.withdrawal.findMany({
        where: { userId: user.id },
        select: {
          id: true, amountCents: true, status: true, providerRef: true,
          pixKeyMasked: true, createdAt: true, updatedAt: true,
          statusHistory: {
            select: { toStatus: true, note: true, createdAt: true },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      authPrisma.ledgerEntry.findMany({
        where: { userId: user.id, type: "CASHIER_COMMISSION_CREDIT" },
        select: { id: true, productCode: true, settlementId: true, amountCents: true, availableAt: true, createdAt: true, description: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      authPrisma.user.findUnique({ where: { id: user.id }, select: { pixKeyMasked: true, withdrawalBlockedUntil: true } }),
    ]);
    return NextResponse.json({
      pixKeyMasked: owner?.pixKeyMasked ?? null,
      withdrawalBlockedUntil: owner?.withdrawalBlockedUntil?.toISOString() ?? null,
      availableCents: available._sum.amountCents ?? 0,
      lockedCents: locked._sum.amountCents ?? 0,
      commissionEntries: commissionEntries.map((entry) => ({ ...entry, availableAt: entry.availableAt?.toISOString() ?? null, createdAt: entry.createdAt.toISOString() })),
      withdrawals: withdrawals.map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
        statusHistory: item.statusHistory.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
      })),
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar a carteira consolidada." }, { status: 500, headers });
  }
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (!cashierOnly(user.role, user.mustChangePassword)) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  try {
    const withdrawal = await requestWalletWithdrawal(user.id, "CASHIER");
    return NextResponse.json({
      success: true,
      withdrawal,
      message: withdrawal.status === "FAILED"
        ? "O Asaas recusou a transferência. O valor foi devolvido à sua carteira."
        : "Saque encaminhado ao Asaas. A confirmação será atualizada após retorno do banco.",
    }, { status: 202, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "INSUFFICIENT_AVAILABLE_BALANCE") return NextResponse.json({ error: "Não há saldo disponível para sacar." }, { status: 409, headers });
    if (code === "PIX_KEY_NOT_REGISTERED") return NextResponse.json({ error: "O Administrador Geral ainda não cadastrou sua chave Pix." }, { status: 409, headers });
    if (code === "WITHDRAWAL_ALREADY_IN_PROGRESS") return NextResponse.json({ error: "Já existe um saque em processamento." }, { status: 409, headers });
    if (code === "WITHDRAWAL_TEMPORARILY_BLOCKED") return NextResponse.json({ error: "Saques temporariamente bloqueados. Tente novamente após o prazo informado." }, { status: 423, headers });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return NextResponse.json({ error: "A carteira foi atualizada simultaneamente. Atualize o saldo e tente novamente." }, { status: 409, headers });
    return NextResponse.json({ error: "Não foi possível solicitar o saque." }, { status: 500, headers });
  }
}
