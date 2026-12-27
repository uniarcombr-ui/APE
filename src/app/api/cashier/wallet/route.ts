import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { maskPixKey, parsePixKeyInput } from "@/lib/wallet/pix-key";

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
    const [available, locked, withdrawals, commissionEntries] = await Promise.all([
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
    ]);
    return NextResponse.json({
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

  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const input = parsePixKeyInput(payload);
  if (!input) return NextResponse.json({ error: "Informe um tipo e uma chave Pix válidos." }, { status: 400, headers });

  try {
    const result = await authPrisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} AND "role" = 'CASHIER' FOR UPDATE`;
      const now = new Date();
      const ledger = await tx.ledgerEntry.aggregate({
        where: { userId: user.id, OR: [{ availableAt: null }, { availableAt: { lte: now } }] },
        _sum: { amountCents: true },
      });
      const availableCents = ledger._sum.amountCents ?? 0;
      if (availableCents <= 0) throw new Error("INSUFFICIENT_AVAILABLE_BALANCE");

      const withdrawalId = "wdr_" + randomUUID().replace(/-/g, "");
      const withdrawal = await tx.withdrawal.create({
        data: {
          id: withdrawalId,
          userId: user.id,
          amountCents: availableCents,
          pixKey: input.pixKey,
          pixKeyType: input.pixKeyType,
          pixKeyMasked: maskPixKey(input.pixKey),
          paymentReference: null,
          status: "PENDING",
          reviewedById: null,
          idempotencyKey: "cashier-wallet-withdrawal:" + randomUUID(),
        },
      });
      await tx.ledgerEntry.create({
        data: {
          userId: user.id,
          withdrawalId: withdrawal.id,
          type: "WITHDRAWAL_RESERVE",
          amountCents: -availableCents,
          currency: "BRL",
          idempotencyKey: "cashier-wallet-withdrawal-reserve:" + withdrawal.id,
          description: "Reserva do saldo consolidado para saque Pix " + withdrawal.id,
        },
      });
      await tx.withdrawalStatusHistory.create({
        data: {
          withdrawalId: withdrawal.id,
          fromStatus: null,
          toStatus: "PENDING",
          actorId: user.id,
          note: "Solicitação de saque da carteira consolidada do cambista.",
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: user.id,
          action: "CASHIER_WALLET_WITHDRAWAL_REQUESTED",
          entityType: "Withdrawal",
          entityId: withdrawal.id,
          metadata: {
            amountCents: availableCents,
            pixKeyMasked: maskPixKey(input.pixKey),
            pixKeyType: input.pixKeyType,
            status: withdrawal.status,
            wallet: "APE_CONSOLIDATED",
          },
        },
      });
      return { id: withdrawal.id, amountCents: availableCents };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json({
      success: true,
      withdrawal: { ...result, status: "PENDING", availableCents: 0 },
      message: "Solicitação de saque recebida.",
    }, { status: 201, headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "A carteira foi atualizada simultaneamente. Atualize o saldo e tente novamente." }, { status: 409, headers });
    }
    if (error instanceof Error && error.message === "INSUFFICIENT_AVAILABLE_BALANCE") {
      return NextResponse.json({ error: "Não há saldo disponível para sacar." }, { status: 409, headers });
    }
    return NextResponse.json({ error: "Não foi possível solicitar o saque." }, { status: 500, headers });
  }
}
